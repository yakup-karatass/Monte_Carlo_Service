import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./ui/App";
import { installTrustedTypesPolicy } from "./ui/lib/trustedTypes";
import { initLang } from "./ui/i18n";
import "./ui/styles/app.css";

installTrustedTypesPolicy();
initLang();

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
