import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { Net } from "./views/Oops.jsx";
import "./styles.css";

createRoot(document.getElementById("root")).render(<StrictMode><Net><App /></Net></StrictMode>);
