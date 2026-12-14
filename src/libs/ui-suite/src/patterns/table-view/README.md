# `table-view` — la barra de las tablas de bandeja

La barra que va pegada encima de la tabla de una bandeja (D-050, D-1023): a la izquierda, la línea «25 expedientes en esta
página · actualizado hace 2 min»; a la derecha, Actualizar · las acciones de la pantalla (Exportar) · el menú «⋮» de columnas
y densidad. Es una sola fila: en `compact` «Actualizar» queda en la línea de resultados (D-995) y el menú «⋮» no se ofrece,
porque no hay tabla. No conoce el dominio: la pantalla le pasa los textos, el resumen, la hora de la lectura, qué hacer al
actualizar y las columnas.

La usan la bandeja de expedientes (`sil-app/.../inbox/InboxPage.tsx`) y la de solicitudes
(`sil-app/.../requests-inbox/RequestsInboxPage.tsx`), con los textos de `TABLE_TOOLBAR_TEXTS` de `inbox/texts.ts`.

```tsx
<TableToolbar
  texts={TEXTOS}                    // TableToolbarTexts: «Actualizar la bandeja», «Acciones de la tabla», secciones del menú
  summary={resumen}                 // vacío sin filas: entonces tampoco se dice la antigüedad
  readAt={leidoEn}                  // `dataUpdatedAt` de React Query
  onRefresh={hayBusqueda ? actualizar : undefined}   // sin nada que actualizar, el botón se ve deshabilitado
  actions={<ExportMenu ... />}      // entre «Actualizar» y «⋮»
  options={{ columns, visible, onVisibleChange, density, onDensityChange }}   // sin options, no hay menú «⋮»
/>
```

## Estructura

```text
table-view/
├── index.ts               API pública: lo único que se importa desde fuera
├── types.ts               textos, opciones del menú «⋮» y `Density`
├── TableToolbar.tsx       la barra: resultado, refrescar, acciones y menú «⋮»
├── TableOptionsMenu.tsx   el menú «⋮»: columnas y densidad
├── ResultLine.tsx         la línea «25 expedientes en esta página · actualizado hace 2 min» (también la usa «Servicios planificados»)
└── TableToolbar.test.tsx  pruebas con otra configuración que las bandejas
```

## Lo que se retiró (2026-11-16, revisión del PR #249)

Hasta esa fecha esta carpeta traía además `TableView` (barra + estados + tabla), su vía por JSON (`JsonTableView`, `json/`) y
`TwoLinesCell`, y `patterns/filter-bar/` una barra de filtros completa (`FilterBar`, `JsonFilterBar`, `FilterSearch`…): unas
2000 líneas que no usaba ninguna pantalla. Se retiraron (YAGNI) y se conservaron solo las piezas que ya comparten las dos
bandejas. Si una pantalla las necesita, se recuperan del historial (`git show ddf6746e:src/libs/ui-suite/src/patterns/filter-bar/`)
con su consumidor en el mismo cambio.
