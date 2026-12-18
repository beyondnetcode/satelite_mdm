import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App.tsx";
import { recordarLanzador } from "./session/salida-al-lanzador.ts";
import "./styles.css";

// Recuerda el lanzador de la suite que abrió MDM: «Cerrar sesión» vuelve a él (D-031 de SSM).
recordarLanzador();

const root = document.getElementById("raiz");
if (root === null) throw new Error("Falta el elemento #raiz en index.html");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
