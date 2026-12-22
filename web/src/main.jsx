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
function syncAppHeight() {
  const h = Math.round(window.visualViewport?.height ?? window.innerHeight);
  document.documentElement.style.setProperty("--app-height", `${h}px`);
}
syncAppHeight();
window.visualViewport?.addEventListener("resize", syncAppHeight);
window.visualViewport?.addEventListener("scroll", syncAppHeight);
window.addEventListener("resize", syncAppHeight);
window.addEventListener("orientationchange", syncAppHeight);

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

// Wait for the active language so the first screen is not a flash of English.
loadCatalog(detectLang()).catch(() => {}).finally(renderApp);
