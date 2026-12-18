import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { AuthProvider } from "./auth.js";
import { I18nProvider } from "./i18n.js";
import { applyTheme } from "./theme.js";
import { registerSW } from "virtual:pwa-register";
import "./index.css";

applyTheme();

// Keep the installed PWA on the latest build without a hard refresh.
registerSW({ immediate: true });

// StrictMode is left off: it double-mounts effects in dev and would open a
// throwaway socket. Reconnects reuse the same player id, but the extra socket
// is still noise.
ReactDOM.createRoot(document.getElementById("root")).render(
  <I18nProvider>
    <AuthProvider>
      <App />
    </AuthProvider>
  </I18nProvider>
);
