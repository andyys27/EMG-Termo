import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/lora/400.css";
import "@fontsource/lora/400-italic.css";
import "@fontsource-variable/inter";
import App from "./App";
import "./styles.css";

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
