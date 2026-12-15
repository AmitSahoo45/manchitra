import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/anek-latin/wdth.css";
import { App } from "./App";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/stage.css";
import "./styles/controls.css";
import "./styles/charts.css";
import "./styles/tables.css";
import "./styles/sections.css";
import "./styles/story.css";
import "./styles/footer.css";

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
