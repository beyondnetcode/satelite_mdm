import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App.tsx";
import { GATEWAY_SESSION_ENABLED } from "./session/gateway-session.ts";
import { recordarLanzador } from "./session/salida-al-lanzador.ts";
import { watchSuiteSession } from "./session/session-broadcast.ts";
import "./styles.css";

// Recuerda el lanzador de la suite que abrió MDM: «Cerrar sesión» vuelve a él con la sesión de la suite viva (D-040 de SSM).
recordarLanzador();

// Cierre global sin restos (D-038 de SSM): bajo el gateway, MDM comparte origen con la suite; si se cierra la sesión en
// otra pestaña, esta vuelve al acceso de la suite (`/sign-in`, dirección de satelite_ssm), y «Atrás» no revive una página de MDM desde la caché.
if (GATEWAY_SESSION_ENABLED) watchSuiteSession("/sign-in");

const root = document.getElementById("raiz");
if (root === null) throw new Error("Falta el elemento #raiz en index.html");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
