// Networking helpers. Everything the app needs to know about *where* the
// backend lives is centralized here.
//
// - In dev (`vite`), the websocket connects straight to ws://localhost:8080/ws
//   and /upload is proxied (see vite.config.js).
// - In a same-origin production build (served by the Go binary behind Caddy),
//   the websocket uses wss://<host>/ws and /upload is a relative URL.
//
// You can override the backend explicitly with VITE_WS_BASE (e.g.
// "wss://kindred.example.com").

const WS_BASE = import.meta.env.VITE_WS_BASE;
const NATIVE_WS = "wss://sympathie.onrender.com";
const NATIVE_HTTP = "https://sympathie.onrender.com";

export function isNativeApp() {
  if (typeof window === "undefined") return false;
  return Boolean(
    window.Capacitor?.isNativePlatform?.() ||
      /^(capacitor|ionic):/i.test(window.location.protocol)
  );
}

export function wsUrl(code, name, playerId) {
  let base = WS_BASE;
  if (!base) {
    if (isNativeApp()) {
      base = NATIVE_WS;
    } else if (import.meta.env.DEV) {
      base = "ws://localhost:8080";
    } else {
      const proto = window.location.protocol === "https:" ? "wss" : "ws";
      base = `${proto}://${window.location.host}`;
    }
  }
  const params = new URLSearchParams({ code, name });
  if (playerId) params.set("pid", playerId);
  return `${base}/ws?${params.toString()}`;
}

export function httpBase() {
  return import.meta.env.VITE_HTTP_BASE || (isNativeApp() ? NATIVE_HTTP : "");
}

// downscaleImage shrinks a (possibly huge) phone photo to at most `max` px on
// its longest side and re-encodes as JPEG. This makes uploads fast on mobile
// data and respects EXIF orientation so iOS photos aren't rotated. Falls back
// to the original file if anything goes wrong.
export async function downscaleImage(file, max = 1024, quality = 0.8) {
  if (!file || !file.type?.startsWith("image/")) return file;
  // GIFs would lose animation; keep them as-is.
  if (file.type === "image/gif") return file;
  try {
    const bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    let { width, height } = bitmap;
    if (width > height && width > max) {
      height = Math.round((height * max) / width);
      width = max;
    } else if (height > max) {
      width = Math.round((width * max) / height);
      height = max;
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality)
    );
    if (!blob) return file;
    const name = (file.name || "photo").replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

// Upload a single image File to the backend, returning the public URL. The
// image is downscaled client-side first.
export async function uploadImage(file) {
  const optimized = await downscaleImage(file);
  const form = new FormData();
  form.append("file", optimized);
  const res = await fetch(`${httpBase()}/upload`, { method: "POST", body: form });
  if (!res.ok) {
    throw new Error(`upload failed: ${res.status}`);
  }
  const data = await res.json();
  return data.url;
}

// joinUrl builds the shareable URL that a QR code encodes. Scanning it opens
// this same site with the code pre-filled. Uses the current origin so it works
// on localhost, LAN, or the live site automatically. Native apps have no
// website origin, so they use VITE_PUBLIC_ORIGIN, then the live site.
export function joinUrl(code) {
  const native =
    window.Capacitor?.isNativePlatform?.() ||
    /^(capacitor|ionic):/i.test(window.location.protocol);
  const origin = native
    ? import.meta.env.VITE_PUBLIC_ORIGIN || "https://playpiko.app"
    : window.location.origin;
  return `${origin}/?join=${encodeURIComponent(code)}`;
}

// Resolve a card image src (which the server stores as /uploads/...) into a URL
// the browser can actually load, accounting for an explicit HTTP base.
export function resolveSrc(src) {
  if (!src) return src;
  if (/^https?:\/\//.test(src)) return src;
  return `${httpBase()}${src}`;
}

// Card tiles are small. Ask the server for a thumbnail so a tablet does not
// decode the full stored photo for every square in the lobby.
export function thumbSrc(src, width = 240) {
  const url = resolveSrc(src);
  if (!url) return url;
  if (url.startsWith("blob:") || url.startsWith("data:")) return url;
  if (!url.includes("/uploads/")) return url;
  return `${url}${url.includes("?") ? "&" : "?"}w=${width}`;
}

// Pinterest search tiles are ~180px. 236x is enough to choose a picture;
// import still uses the larger search URL.
export function pinThumbUrl(url) {
  if (!url || typeof url !== "string") return url;
  return url.replace(/^(https:\/\/(?:[\w.-]+\.)?pinimg\.com)\/(?:\d+x|originals)\//i, "$1/236x/");
}

async function readJSON(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "search_failed");
    err.code = data.error || "search_failed";
    throw err;
  }
  return data;
}

function authHeaders() {
  try {
    const token = localStorage.getItem("sympathie.auth");
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

export async function searchImages(query, limit = 80) {
  const q = encodeURIComponent(query);
  const n = encodeURIComponent(String(limit));
  return readJSON(await fetch(`${httpBase()}/images/search?q=${q}&limit=${n}`, { headers: authHeaders() }));
}

export async function searchBoard(link, limit = 80) {
  const url = encodeURIComponent(link);
  const n = encodeURIComponent(String(limit));
  return readJSON(await fetch(`${httpBase()}/images/board?url=${url}&limit=${n}`, { headers: authHeaders() }));
}

export function pinterestPreview(imageUrl) {
  return `${httpBase()}/pinterest/img?url=${encodeURIComponent(imageUrl)}`;
}

export async function importSearchedImage(item) {
  const res = await fetch(`${httpBase()}/images/import`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: item.image }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.url) {
    throw new Error(data.error || "import failed");
  }
  return data.url;
}
