import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./fonts/fonts.css";
import "./styles/app.css";
import App from "./App";
import { store } from "./lib/store";
import { drawAppIcon, openDesktop } from "./lib/platform";

store.start();

// inside the installed desktop app: give it its own icon
openDesktop().then((desktop) => {
  if (desktop?.app?.dock) desktop.app.dock.setIcon(drawAppIcon()).catch(() => {});
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
