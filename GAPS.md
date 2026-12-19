# GAPS.md — organizacion-mdm

> **Estado:** Activo | **Propietario:** Organización S.A. | **Regla:** S-20
> **Pendientes:** 2 · **En curso:** 0 · **Cerrados:** 1 · **Total:** 3

Registro único de gaps y oportunidades de este satélite. Los contadores de arriba los recalcula el validador; no se editan a mano.

Se ordena y recalcula en cada commit, mediante el validador que provee el plugin `organizacion-core`:

```bash
# La copia instalada la declara el cliente en installed_plugins.json: se lee
# de ahí, no del número mayor del caché, que nunca se recoge (ADR-0169 §2.6).
ORG_CORE=$(node -e '
  const { resolve } = require("path");
  const registro = process.env.HOME + "/.claude/plugins/installed_plugins.json";
  let entradas = [];
  try { entradas = require(registro).plugins?.["organizacion-core@organizacion"] ?? []; } catch {}
  const aqui = process.cwd();
  const entrada = entradas.find((e) => e.projectPath && resolve(e.projectPath) === aqui)
    ?? entradas.find((e) => e.scope === "user")
    ?? entradas[0];
  if (!entrada?.installPath) {
    console.error("organizacion-core no está instalado; ejecuta: claude plugin enable organizacion-core@organizacion");
    process.exit(1);
  }
  console.log(entrada.installPath);
')
node "$ORG_CORE/scripts/validate-gaps.mjs" --fix
```

## Orden canónico

Los **pendientes van siempre primero**. Después: criticidad, luego complejidad — para que a igual criticidad se ataque antes lo barato.

## Reglas duras

- IDs únicos con formato `G-NNN`.
- La **dimensión** debe ser una casilla de [MADUREZ.md](./MADUREZ.md): el validador las deriva de su columna `Dim.`.
- Un gap **`Cerrado` exige evidencia**: commit, PR o ADR. El validador rechaza un cierre sin respaldo.
- Cada gap declara su **`Apertura`** en formato `AAAA-MM-DD`. Sin fecha no hay antigüedad, y sin antigüedad un gap envejece invisible.
- Cada casilla de madurez con nivel < 5 necesita **al menos un gap en su dimensión**. Lo comprueba `validate-correspondencia.mjs`.

> **Reinicio 2026-12-18:** el registro anterior (con todos sus gaps) quedó archivado sin cambios en [GAPS-backlog.md](./GAPS-backlog.md). Este registro arranca desde las pruebas actuales del prototipo.

## Registro

| ID | Gap u Oportunidad | Criticidad | Complejidad | Estado | Dimensión | Evidencia | Apertura |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| G-718 | Fuera de §5, [UI-MDM-001](./docs/02-diseno/especificacion-ui-mdm-001.es.md) (§1 a §4 y §7) sigue citando `src/libs/ui-sil` y afirmaciones de cuando existía `sil-app` (p. ej. que `SearchBar` o `ErrorSummary` solo viven en `sil-app`, hoy en `ui-suite`); hay que revisarla entera contra `src/libs/ui-suite` y retirar lo obsoleto | Baja | Baja | Pendiente | SDLC-Diseno | — | 2026-12-18 |
| G-719 | El selector de fecha acoplado de [`DateField.tsx`](./src/libs/ui-suite/src/DateField.tsx) mide 320 dp de ancho (`w-80`) con días de 40 dp (`size-10`), y el contenedor de M3 (`md.comp.date-picker.docked`) es de 360 × 456 dp con días de 48 dp; ajustar el tamaño del calendario y su prueba, o declarar la desviación en [UI-MDM-001 §7.1](./docs/02-diseno/especificacion-ui-mdm-001.es.md#71-desviaciones) | Baja | Baja | Pendiente | SDLC-Construccion | — | 2026-12-18 |
| G-720 | **Cerrar sesión en MDM cerraba también la sesión de la suite** (salía por `/salir`, D-039 de `satelite_ssm`). **Corregido (2026-12-19):** conforme a D-040 de `satelite_ssm`, MDM cierra solo su subsesión en el gateway y vuelve al lanzador con la sesión de la suite viva | Alta | Baja | Cerrado | Arq-Seguridad | `src/apps/mdm-web/src/session/salida-al-lanzador.ts` (`volverALaSuite`); `MdmHost.tsx`; `salida-al-lanzador.test.ts` («cerrar sesión vuelve al lanzador … (D-040)»); `nx run-many -t test typecheck lint -p mdm-web` en verde | 2026-12-19 |

---

<p align="center">
  <strong>© Organización S.A.</strong> · RUC 20100412447 · Operador Logístico Aduanero desde 1978
</p>
