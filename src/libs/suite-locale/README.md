# suite-locale (`@suite/locale`) — reglas regionales de la suite, sin React

> **Estado:** provisional | **Fase:** 3 — Construcción

Utilidad sin estado ni dependencias npm (S-07, ADR-0109 P-FE-10) con las reglas regionales que comparten la interfaz, los contratos, el dominio y los simuladores:

- **Hora de Lima.** `LIMA` (`'America/Lima'`, RNF-013); `limaInstant(fecha, hora)`, el instante RFC 3339 de una fecha y hora de Lima con el desfase que Lima tiene en ese momento, calculado con la zona IANA de `Intl` y nunca con el literal `-05:00` (no valida: quien llama ya comprobó la fecha y la hora); y `nowInLima(instante)`, la fecha y la hora de pared de Lima.
- **Fechas civiles.** `CivilDay`, `readIsoDate`, `toIsoDate` y `displayDate` (`AAAA-MM-DD` ↔ `dd/mm/aaaa`), sin zona: una fecha civil no es un instante.
- **Texto buscado.** `foldSearchText`, `matchesSearchText` y `findSearchText`: la regla única para comparar un texto buscado (sin tildes, en minúsculas del español y con los espacios unidos).

**Por qué existe.** `@sil/contracts` y el dominio de `@sil/app` necesitaban estas reglas y las tomaban de `@suite/ui`, una librería de interfaz con React, por dos subrutas (`/dates` y `/search-text`) que además saltaban la federación. Desde `@suite/ui` 1.2.0 viven aquí; `@suite/ui` las reexporta sin cambiar su API.

**Fronteras.** Etiquetas `scope:shared` y `type:util`. La regla `type:util` de `eslint.config.mjs` solo deja depender de otras utilidades y prohíbe React, React DOM, React Router y TanStack: corre igual en el navegador que en Node. Es un **paquete del espacio de trabajo** (`workspaces`, `package.json` con versión, alias en `tsconfig.base.json` y en `tools/federation/shared-dependencies.ts`), no un alias de Vite. **No es un compartido de la federación**: no tiene estado, así que cada build lleva su copia.
