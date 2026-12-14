# suite-zip (`@suite/zip`) — ZIP de plataforma, sin React

> **Estado:** provisional | **Fase:** 3 — Construcción

Utilidad sin estado ni dependencias npm (S-07, ADR-0109 P-FE-10) para el paquete ZIP de los libros `.xlsx`:

- `zipStore` y `crc32`: escriben un ZIP sin compresión (método 0). Los usa la exportación de tablas de `@suite/ui` (`toXlsx`) y la plantilla de las clases IMO del simulador de MDM.
- `readZip` y `hasZipSignature`: leen un ZIP como lo guarda Excel (deflate con `DecompressionStream('deflate-raw')`). Devuelven `null` si el archivo no se puede leer o supera el tope descomprimido (`maxBytes`, 16 MiB por omisión). No comprueban el CRC. Los usa la importación de clases IMO de `@mdm/mock`.

**Fronteras.** Etiquetas `scope:shared` y `type:util`. La regla `type:util` de `eslint.config.mjs` solo deja depender de otras utilidades y prohíbe React, React DOM, React Router y TanStack: la librería corre igual en el navegador que en Node (el script `scripts/mdm-dev/exportar-demo-simulador.mjs` carga el mock sin bundler). Es un **paquete del espacio de trabajo** (`workspaces`, `package.json` con versión, alias en `tsconfig.base.json` y en `tools/federation/shared-dependencies.ts`), no un alias de Vite. **No es un compartido de la federación**: no tiene estado, así que cada build lleva su copia.
