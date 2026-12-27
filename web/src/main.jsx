import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { AuthProvider } from "./auth.js";
import { FeaturesProvider } from "./features.js";
import { PremiumProvider } from "./premium.jsx";
import { detectLang, I18nProvider, loadCatalog } from "./i18n.js";
import { applyTheme } from "./theme.js";
import { registerSW } from "virtual:pwa-register";
import "./index.css";

applyTheme();

// iOS Safari's URL/tool chrome changes the visible height; pin the app shell
// to visualViewport so fit screens do not get crushed or clipped.
// Scroll is ignored: iOS fires visualViewport scroll while typing and that
// used to rewrite --app-height on every keystroke.
let lastAppHeight = 0;
let appHeightFrame = 0;
function syncAppHeight() {
  const h = Math.round(window.visualViewport?.height ?? window.innerHeight);
  if (!h || Math.abs(h - lastAppHeight) < 2) return;
  lastAppHeight = h;
  document.documentElement.style.setProperty("--app-height", `${h}px`);
}
function scheduleAppHeight() {
  if (appHeightFrame) return;
  appHeightFrame = window.requestAnimationFrame(() => {
    appHeightFrame = 0;
    syncAppHeight();
  });
}
syncAppHeight();
window.visualViewport?.addEventListener("resize", scheduleAppHeight);
window.addEventListener("resize", scheduleAppHeight);
window.addEventListener("orientationchange", scheduleAppHeight);

// Native Capacitor shells ship their own assets; skip the service worker there.
const nativeShell =
  window.Capacitor?.isNativePlatform?.() ||
  /^(capacitor|ionic):/i.test(window.location.protocol);

function renderApp() {
  // StrictMode is left off: it double-mounts effects in dev and would open a
  // throwaway socket. Reconnects reuse the same player id, but the extra socket
  // is still noise.
  ReactDOM.createRoot(document.getElementById("root")).render(
    <I18nProvider>
      <AuthProvider>
        <FeaturesProvider>
          <PremiumProvider>
            <App />
          </PremiumProvider>
        </FeaturesProvider>
      </AuthProvider>
    </I18nProvider>
  );
  if (!nativeShell) {
    // Register after the first paint so the service worker does not compete
    // with the home screen on a slow phone.
    const start = () => registerSW({ immediate: true });
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
  }
}

// Paint immediately. English is already in the first bundle; other catalogs
// swap in from I18nProvider so a slow language file cannot leave a blank page.
renderApp();
loadCatalog(detectLang()).catch(() => {});
