# Especificación UI — MDM: tokens, anatomía y componentes de `mdm-app`

<p align="right">
  <img src="https://img.shields.io/badge/ORG%20S.A.-Operador_Log%C3%ADstico_Aduanero-0f3e67?style=for-the-badge&logoColor=white" alt="Organización S.A.">
  <img src="https://img.shields.io/badge/Estado-Borrador-825500?style=flat-square" alt="Estado">
  <img src="https://img.shields.io/badge/Versi%C3%B3n-0.2.12-042139?style=flat-square" alt="Versión">
</p>

> **Código:** `UI-MDM-001`
> **Fase:** 2 — Diseño
> **Estado:** Borrador. Paso 3 del orden de [D-044](../../DECISIONS.md#decisiones-locales): traduce la especificación UX a tokens, anatomía y componentes.
> **Entrada UX:** [UX-MDM-001](./especificacion-ux-mdm-001.es.md) (§5 Pantallas, §6 Microcopy, §7 Accesibilidad).
> **Sistema de diseño compartido:** [UI-SIL-001](especificacion-ui-sistema-diseno-sil-001.es.md), implementado en `src/libs/ui-tokens` y `src/libs/ui-suite`.
> **Contrato:** [contrato de la API de Party](../03-construccion/contrato-api-party-mdm-002.es.md) (solo los campos y estados que la UI pinta).
> **Cambiado por:** [D-074](../../DECISIONS.md#decisiones-locales) (2026-12-25): donde dice «Organizaciones», la pantalla dice «Socios de negocio», en `/mdm/socios-de-negocio`; la dirección anterior redirige. La ficha añade la empresa de cada rol, la clasificación y el propósito de cada sede. Los textos citados del contrato y de UX conservan «organización»; §1 a §5 y §7 se contrastaron con el código el 2026-12-31 (versión 0.2.11)
> **Direcciones:** desde [D-103](../../DECISIONS.md#decisiones-locales) (2026-12-31) las direcciones de MDM van en inglés y las que cita este documento, en español, redirigen; la equivalencia está en `src/libs/mdm-app/src/presentation/legacy-addresses.ts`
> **Hub del área:** [MDM — Datos Maestros](./hub-mdm.es.md)

---

**Evidencia y supuestos.** Cada regla cita la sección de UX-MDM-001, de UI-SIL-001 o el archivo de `src/libs` que la sostiene; si el texto y el código no coinciden, **manda el código** (contrastado el 2026-12-31, [G-718](../../GAPS.md)). Los contrastes de §2 se **calcularon** con la fórmula de WCAG 2.2 sobre `src/libs/ui-tokens/src/colors.generated.css` (claro y oscuro). Lo que no tiene respaldo se marca **SUPUESTO** con su identificador `SU-UI-MDM-xx` (§7.2).

## 1. Propósito y relación con el sistema de diseño compartido

Fija **cómo se ve y de qué piezas se compone** la interfaz web de MDM (`mdm-app`, montada en el shell de la suite como un `SystemModule` más según [D-044](../../DECISIONS.md#decisiones-locales) y [D-026](../../DECISIONS.md#decisiones-locales)). Describe lo construido en `src/libs/mdm-app`.

**Un solo sistema de diseño para la suite.** MDM no tiene sistema visual propio: consume la cadena de tokens de [UI-SIL-001 §3.1](especificacion-ui-sistema-diseno-sil-001.es.md#31-la-cadena-de-tokens-y-su-origen) (ADR-0110, Material Design 3 sobre Tailwind v4 en modo CSS-first) y los componentes de `ui-suite` (paquete `@suite/ui`) y `suite-header` (`@suite/header`), con el color de [D-023](../../DECISIONS.md#decisiones-locales) y la conformidad M3 en los cinco tamaños de ventana de [D-021](../../DECISIONS.md#decisiones-locales).

| Capa | Dónde vive | Qué hace MDM |
| :--- | :--- | :--- |
| Nivel 1 y 2: roles de color, escala tipográfica, forma, elevación, movimiento, capas de estado, puntos de corte | `src/libs/ui-tokens/src`: `colors.generated.css`, `tokens.generated.css`, `theme-map.generated.css` y `theme.css` | **Solo consume.** No crea tokens de color, tipografía, forma ni movimiento |
| Nivel 3: tokens de componente compartidos (`--table-header`, `--table-row-one-line`, `--table-row-two-lines`, `--field-background`) | `theme.css` | Consume los existentes |
| Componentes base y patrones de lista y búsqueda | `src/libs/ui-suite/src` y su carpeta `patterns` | Reutiliza (§5.1); propone a `ui-suite` lo que sea genérico (§5.3) |
| Marco de la aplicación y cabecera de página | `src/libs/suite-header/src`: `SystemFrame`, `PageHeader` | Aporta los destinos y la acción de la página (§3.1) |
| Composiciones de dominio (etiqueta de estado de la Party, tabla de roles, etc.) | `src/libs/mdm-app/src/presentation` | Las crea **solo** como composición de componentes de `ui-suite` con alias semánticos |

**Tokens nuevos: ninguno de sistema.** El análisis de §2 resuelve todos los estados con los roles existentes (`success`, `warning`, `error`, `secondary-container`, `outline`, `on-surface-variant`) y seis de los ocho tonos de `Tag`. Solo hay **un token de componente**, local a `mdm-app` y derivado de la escala: el ancho de la lista de establecimientos (`--mdm-establishment-list-width: 22.5rem`, 360 dp). Es un ancho de panel de M3 y no un color ni una medida arbitraria; se declara en `src/libs/mdm-app/src/mdm-tokens.css` y se consume como `w-(--mdm-establishment-list-width)` (**SUPUESTO [SU-UI-MDM-01](#72-supuestos)**: que un token de componente local sea aceptable sin pasar por `ui-tokens`). El de 412 dp previsto para P-MDM-01 no existe: esa pantalla no tiene lista-detalle ([§3.2](#32-p-mdm-01--organizaciones)).

**Reglas heredadas sin cambios** ([UI-SIL-001 §3.12](especificacion-ui-sistema-diseno-sil-001.es.md#312-reglas-de-uso-y-prohibiciones)): ningún literal de color ni valor entre corchetes en `.tsx`; todo fondo con su `on-*`; un solo botón relleno por vista; pesos 400 y 500; espaciado en la escala de 4 dp; sombras solo `shadow-level-*`; estado nunca solo por color; **ocultar una acción no es control de acceso** (ADR-0165 P-SEC-01: el servidor decide y la UI pinta el `403`).

```mermaid
flowchart LR
  T["ui-tokens<br/>roles, typescale, shape,<br/>elevation, motion, state"] --> U["ui-suite<br/>Button, Fields, Tag, ModalDialog,<br/>Tabs, CollectionView, Snackbar..."]
  U --> M["mdm-app/presentation<br/>PartyStatusTag, RolesTable,<br/>EstablishmentsPanel..."]
  T --> M
  S["suite-header<br/>SystemFrame y PageHeader"] --> M
```

## 2. Mapeo de tokens por elemento

Todos los estados se pintan con `StatusTag` de `mdm-app` (`common/StatusTag.tsx`), que compone el `Tag` de `ui-suite` (`src/libs/ui-suite/src/Tag.tsx`) con `MdmIcon`. De los ocho tonos de `Tag`, MDM usa los seis de [UI-SIL-001 §4.8](especificacion-ui-sistema-diseno-sil-001.es.md#48-etiqueta-de-estado-y-semáforo) (`block`, `attention`, `progress`, `outline`, `ready`, `quiet`); `info` y `success` no se usan en estos estados. Cada estado lleva **tono + icono + texto**: el significado va en el texto, el icono es decorativo (`aria-hidden`) y el tono refuerza (WCAG 1.4.1). Los iconos siguen [UX-MDM-001 §7](./especificacion-ux-mdm-001.es.md#7-accesibilidad) (activa = círculo, suspendida = pausa, archivada = caja, fusionada = flechas que se unen, cerrado y terminado = aspa, fuera de vigencia = reloj). Los nombres son de Material Symbols; los marcados con † no están en `Icon.tsx` de `ui-suite` y los dibuja `src/libs/mdm-app/src/presentation/common/MdmIcon.tsx` ([§5.3](#53-componentes-a-proponer-para-ui-suite), [G-581](../../GAPS.md)).

**Regla de fila (heredada).** Solo `block`, `attention` y `progress` llevan contenedor de color; lo nominal (`ready`, `quiet`) calla con icono y texto, y lo terminal (`outline`) va delineado. Así una fila de la tabla muestra a lo sumo un contenedor de color salvo anomalía.

### 2.1 Estado de la Party

Fuente: `status` de P-01 y P-03 ([contrato §4 y §5.2](../03-construccion/contrato-api-party-mdm-002.es.md#52-ficha-de-party-p-03)).

| Valor del contrato | Texto (masculino: «el socio de negocio», D-074) | Tono `Tag` | Fondo / texto / icono | Icono | Por qué |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `Active` | Activo | `ready` | sin fondo / `on-surface` / `success` | `check_circle` | Nominal: calla |
| `Suspended` | Suspendido | `attention` | `warning-container` / `on-warning-container` | `pause` | Restringe acciones (contrato §6.2): pide atención |
| `Archived` | Archivado | `outline` | borde `outline` / `on-surface` / `on-surface-variant` | `inventory_2` | Terminal, solo lectura |
| `Merged` | Fusionado | `outline` | igual que `Archived` | `merge` † | Terminal; se muestra, no se produce ([G-537](../../GAPS.md)) |

### 2.2 Estado del rol

El estado visible se **deriva** de `status` (`Active`, `Suspended`, `Terminated`, [DOM-MDM-002 §4.4](./modelo-dominio-organizacion-erp-mdm-002.es.md); el literal es **SUPUESTO [SU-UI-MDM-05](#72-supuestos)**) y de `isCurrent`, `validFrom` y `validTo`, porque «la vigencia manda sobre el estado». La derivación vive en `mdm-app/domain` (función pura, probada), no en el componente.

| Condición | Estado visible | Texto | Tono | Icono |
| :--- | :--- | :--- | :--- | :--- |
| `Active` e `isCurrent` | Vigente | Vigente | `ready` | `check_circle` |
| `Active`, no vigente y `validFrom` > hoy | Futuro | Fuera de vigencia · empieza el {dd/mm/aaaa} | `quiet` | `schedule` |
| `Active`, no vigente y `validTo` < hoy | Vencido | Fuera de vigencia · venció el {dd/mm/aaaa} | `quiet` | `schedule` |
| `Suspended` | Suspendido | Suspendido | `attention` | `pause` |
| `Terminated` | Terminado | Terminado | `outline` | `cancel` |

«Fuera de vigencia» es el término de [UX-MDM-001 §5.4](./especificacion-ux-mdm-001.es.md#54-p-mdm-02--ficha-de-la-organización); el sufijo con la fecha distingue futuro de vencido **con texto**, no con color ni icono (**SUPUESTO [SU-UI-MDM-02](#72-supuestos)**: que el rol vencido sin terminar no merezca `attention`; si negocio lo considera una anomalía que pide terminarlo, pasa a `attention`). «Hoy» es la fecha de `America/Lima` ([SU-MDM-03](./especificacion-ux-mdm-001.es.md#81-supuestos)); la UI no recalcula `isCurrent` del servidor salvo para distinguir futuro de vencido.

### 2.3 Estado del establecimiento

Fuente: `isActive`, `isClosed`, `isPrincipal`, `closedAt` de P-03 y P-16. «Principal» es un **atributo**, no un estado: se muestra como segunda etiqueta junto al estado.

| Condición | Texto | Tono | Icono |
| :--- | :--- | :--- | :--- |
| `isActive` y no `isClosed` | Activo | `ready` | `check_circle` |
| no `isActive` y no `isClosed` | Inactivo | `quiet` | `pause` |
| `isClosed` | Cerrado el {dd/mm/aaaa} (de `closedAt`) | `outline` | `cancel` |
| `isPrincipal` y no `isClosed` (además del estado) | Principal | `quiet` | `star` † |

### 2.4 Estado de la referencia externa

Fuente: `syncStatus` de X-01 ([contrato §5.3](../03-construccion/contrato-api-party-mdm-002.es.md#53-cuerpos-de-los-subrecursos)).

| Valor | Texto | Tono | Icono | Nota |
| :--- | :--- | :--- | :--- | :--- |
| `Linked` | Vinculada | `ready` | `link` | Nominal |
| `PendingSync` | Pendiente de sincronizar | `progress` | `sync` † | En marcha sin incidencia |
| `SyncFailed` | Falló la sincronización | `block` | `sync_problem` † | Sin causa ni reintento: el contrato no los expone ([SU-MDM-17](./especificacion-ux-mdm-001.es.md#81-supuestos), [G-568](../../GAPS.md)) |
| `Unlinked` | Desvinculada | `outline` | `link_off` † | Terminal |

### 2.5 Otros elementos con estado

| Elemento | Condición → texto, tono e icono |
| :--- | :--- |
| Identificador | `isCurrent` → «Vigente», `ready`, `check_circle`; vencido → «Vencido el {fecha}», `outline`, `cancel`; con inicio futuro → «vigente desde» con su fecha, `quiet`, `schedule`; `isPrimary` → segunda etiqueta «Primario», `quiet`, `star` † |
| Relación | `Active` e `isCurrent` → «Vigente», `ready`; `Active` no vigente → «Fuera de vigencia · …» como el rol, `quiet`, `schedule`; `Ended` → «Terminada», `outline`, `cancel` |
| Aviso de Party suspendida (P-MDM-02) | `InlineNotice` `severity="warning"` (`warning-container` / `on-warning-container`, icono `warning`) |
| Aviso de Party archivada o fusionada | `InlineNotice` `severity="neutral"`, con el icono `info` que el componente fija para esa gravedad (no admite otro). UX pide `surface-container-highest`; el `neutral` de `ui-suite` usa `surface-container-low` ([§7.1](#71-desviaciones)) |
| Conflicto `412` (D-MDM-14) | `InlineNotice` `severity="error"` con `announce` (`role="alert"`) |

### 2.6 Contraste verificado

Calculado con WCAG 2.2 (luminancia relativa, `(L1 + 0,05)/(L2 + 0,05)`) sobre los valores actuales de `colors.generated.css`. Umbrales: 4,5:1 texto, 3:1 icono y borde no textual. «Superficie» indica dónde aparece la etiqueta en MDM.

| Par (primer plano / fondo) | Uso en MDM | Mínimo | Claro | Oscuro | Resultado |
| :--- | :--- | ---: | ---: | ---: | :--- |
| `on-surface` / `surface` | Texto de `ready` y `outline` en tabla y tarjeta | 4,5 | 15,03 | 16,52 | Cumple |
| `success` / `surface` | Icono de `ready` | 3 | 6,12 | 10,62 | Cumple |
| `success` / `surface-container-low` | Icono de `ready` en hoja lateral | 3 | 6,46 | 9,15 | Cumple |
| `success` / `surface-container-high` | Icono de `ready` en diálogo básico | 3 | 5,59 | 6,68 | Cumple |
| `on-surface-variant` / `surface` | `quiet` (fuera de vigencia, inactivo, principal) | 4,5 | 5,53 | 10,86 | Cumple |
| `on-surface-variant` / `surface-container-low` | `quiet` en hoja lateral | 4,5 | 5,84 | 9,36 | Cumple |
| `on-warning-container` / `warning-container` | `attention` (suspendida, suspendido) y aviso de suspendida | 4,5 | 13,26 | 7,21 | Cumple |
| `on-secondary-container` / `secondary-container` | `progress` (pendiente de sincronizar) | 4,5 | 7,18 | 7,18 | Cumple |
| `on-error-container` / `error-container` | `block` (falló la sincronización) y aviso `412` | 4,5 | 7,24 | 7,24 | Cumple |
| `outline` / `surface` | Borde de `outline` (archivada, terminado, cerrado, desvinculada) | 3 | 4,27 | 5,70 | Cumple |
| `outline` / `surface-container-low` | Borde de `outline` en hoja lateral | 3 | 4,51 | 4,91 | Cumple |
| `outline` / `surface-container-high` | Borde de `outline` en diálogo | 3 | 3,90 | 3,58 | Cumple |
| `success` / `secondary-container` | Icono de `ready` en la fila **seleccionada** de lista-detalle | 3 | 4,99 | 5,46 | Cumple |
| `on-surface-variant` / `secondary-container` | `quiet` en la fila seleccionada | 4,5 | 4,51 | 5,59 | Cumple |
| `outline` / `secondary-container` | Borde de `outline` en la fila seleccionada | 3 | 3,48 | **2,93** | **No cumple en oscuro** |

**Hallazgo.** En la lista-detalle de establecimientos el elegido se pinta con `secondary-container` ([UI-SIL-001 §3.9](especificacion-ui-sistema-diseno-sil-001.es.md#39-capas-de-estado)); un establecimiento cerrado y seleccionado tendría el borde de su etiqueta a 2,93:1 en oscuro. **Regla de MDM:** en la fila seleccionada la etiqueta `outline` cambia su borde y su texto a `on-secondary-container` (7,18:1). Lo resuelve la propiedad `onSelected` de `Tag`, que usan `EstablishmentStatusTags` y `EstablishmentsPanel` ([G-582](../../GAPS.md), cerrado). **Por verificar:** el par equivalente en las tablas de SIL con fila seleccionada (fuera del alcance de este documento).

Las etiquetas no son interactivas: no tienen capa de estado ni foco, así que no aplica la tabla de capas de [UI-SIL-001 §3.3](especificacion-ui-sistema-diseno-sil-001.es.md#33-contraste-calculado-wcag-22).

## 3. Anatomía por pantalla y diálogo

Traduce a componentes M3 los wireframes de texto de [UX-MDM-001 §5](./especificacion-ux-mdm-001.es.md#5-pantallas). Los tamaños de ventana y sus puntos de corte son los de `theme-map.generated.css` (`--breakpoint-medium` 600 dp, `--breakpoint-expanded` 840 dp, `--breakpoint-large` 1200 dp, `--breakpoint-extra-large` 1600 dp) y se leen en React con `useWindowSizeClass` de `ui-suite`; el CSS usa las variantes `medium:`, `expanded:`, `large:` y `extra-large:`, nunca anchos en píxeles.

### 3.1 Marco común

| Pieza | Componente M3 | Quién la pinta | Tokens y medidas |
| :--- | :--- | :--- | :--- |
| Barra superior | _Small top app bar_ (64 dp) | `SystemFrame` de `suite-header` ([UI-SIL-001 §4.1](especificacion-ui-sistema-diseno-sil-001.es.md#41-barra-superior-top-app-bar)), el mismo que SIL | Desde `medium`, cabecera de la suite en `surface-container` (conmutador, marca, «MDM», nombre, «Rol · Tenant», campana, ayuda y cuenta); en `compact`, `surface` → `surface-container` al desplazar |
| Navegación del sistema | _Navigation rail_ (`medium` o más) o cajón modal (`compact`) | `SystemFrame` de `suite-header` con los destinos que aporta `mdm-app` ([ADR-0245](https://github.com/organizacion-peru/organizacion_arch/blob/main/reference/architecture/adrs/core/0245-portal-comun-de-la-suite-y-traspaso-de-sesion.es.md) D4.1) | **El mismo marco y riel que SIL** ([UI-SIL-001 §4.2](especificacion-ui-sistema-diseno-sil-001.es.md#42-navegación-riel-barra-inferior-y-cajón)): riel contraído de 96 dp en `medium` y desplegado de 256 dp desde `expanded` (token `--md-comp-navigation-drawer-width`), y en `compact` el cajón que abre el botón de menú. Sin barra inferior (M3 pide de 3 a 5 destinos). El riel agrupa sus destinos en Partes, Ubicaciones, Comercio exterior, Servicios, Catálogos y Configuración. «Partes» tiene «Socios de negocio» e «Inquilinos» (`grid_view`, `/mdm/inquilinos`; [D-081](../../DECISIONS.md#decisiones-locales)), este solo con `mdm-api` detrás ([D-084](../../DECISIONS.md#decisiones-locales)); «Configuración» tiene «Conexiones» ([D-061 a D-064](../../DECISIONS.md#decisiones-locales)); la marca del tenant se edita en el Studio de la suite. «Catálogos» incluye «Tipos de rol» (icono `list_alt`, P-MDM-04, [§3.7](#37-p-mdm-04--tipos-de-rol)). La lista completa y sus iconos están en `src/libs/mdm-app/src/presentation/shell/MdmShell.tsx`. El riel **solo lleva destinos**: la acción primaria es de la página (fila siguiente). Sustituye a [SU-UI-MDM-03](#72-supuestos) y cierra [G-584](../../GAPS.md) |
| Título y acción de página | `h1` y acción primaria | `PageHeader` de `suite-header` en las listas; `h1` propio en la ficha y el alta | En las listas, `title-large-emphasized` y, desde `medium`, `headline-small-emphasized`; en la ficha y el alta, `headline-small`. La acción (`primaryAction`, «Nuevo socio de negocio» en P-MDM-01) es un botón relleno desde `medium` y un FAB extendido abajo a la derecha en `compact` |
| Margen de página | — | `mdm-app` | `px-4` (16 dp) en `compact`, `medium:px-6` (24 dp); formularios y texto con ancho máximo de 840 dp; tablas a todo el ancho del contenido |
| Separaciones | — | `mdm-app` | Entre secciones `gap-8` (32 dp); entre grupos `gap-6` (24 dp); entre campos `gap-4` (16 dp); entre controles contiguos `gap-2` (8 dp) |
| Pie institucional | — | No se pinta en `mdm-app` (pantallas densas, como el shell de SIL, [UI-SIL-001 §4.14](especificacion-ui-sistema-diseno-sil-001.es.md#414-pie-institucional)) | — |

**Jerarquía tipográfica común** (escala de [UI-SIL-001 §3.4](especificacion-ui-sistema-diseno-sil-001.es.md#34-tipografía), sin estilos nuevos):

| Nivel | Estilo | Ejemplo en MDM |
| :--- | :--- | :--- |
| `h1` de pantalla | El de la fila «Título y acción de página» de arriba | «Socios de negocio», código del socio en P-MDM-02 |
| Subtítulo de cabecera | `body-large` | Razón social y nombre comercial bajo el código |
| `h2` de sección o pestaña | `title-large` (22/28/400) | «Roles de ACME» (visualmente oculto si la pestaña ya lo nombra) |
| Grupo de formulario (`legend`) | `title-medium` (16/24/500) | «Identificador primario» |
| Cabecera de columna, pestaña | `title-small` (14/20/500) | «Razón social» |
| Celda | `body-medium` | Valores de la tabla |
| Código de la fila (enlace) | `body-medium-emphasized`, `primary` (`TABLE_STYLES.rowLink`) | «ACME» |
| Segunda línea de celda | `body-small`, `on-surface-variant` (`TABLE_STYLES.secondaryLine`) | Razón social bajo el código en `medium` |
| Fechas, identificadores, ubigeo, anexo | `tabular-nums` | «20601234567», «01/01/2024» |

### 3.2 P-MDM-01 — Organizaciones

Ruta `/mdm/business-partners`; la pantalla se titula «Socios de negocio» ([D-074](../../DECISIONS.md#decisiones-locales)). Código: `src/libs/mdm-app/src/presentation/features/organizations`.

```mermaid
flowchart TD
  A["SystemFrame: barra superior y riel"] --> B["PageHeader: h1 Socios de negocio + acción de alta"]
  B --> C["ListSearchBar + botón tune Opciones de búsqueda"]
  C --> D["Chips: Rol, Estado, país e identificador aplicados + Limpiar filtros"]
  D --> E{"¿Hay búsqueda o filtro?"}
  E -- "no" --> F["EmptyState que invita a filtrar"]
  E -- "sí" --> G["ResultCount con role=status"]
  G --> H{"Tamaño"}
  H -- "compact" --> I["CardList + Cargar más"]
  H -- "medium" --> J["Tabla reducida + paginación"]
  H -- "expanded o más" --> K["Tabla completa + paginación"]
```

| Pieza | Componente | Anatomía y tokens |
| :--- | :--- | :--- |
| Búsqueda por texto | `ListSearchBar` sobre `SearchBar` de `ui-suite` (píldora de 48 dp) | Icono `search`, campo y botón para limpiar; vista de búsqueda con las recientes; reconoce un identificador escrito. Sin búsqueda ni filtro no se consulta: `EmptyState` que invita a filtrar |
| Opciones de búsqueda | `SearchOptionsDialog` sobre `AdvancedSearchFrame` de `ui-suite`, que abre el botón `tune` | Texto, identificador (`IdentifierFields`: país, esquema y valor), país, roles, estado y unidad de negocio. Diálogo `basic` desde `medium` y `bottom-sheet` en `compact` |
| Filtros | `FilterChip` «Rol», `ChoiceChip` «Estado», `InputChip` del país y del identificador aplicados; «Limpiar filtros» visible solo con filtros | Fila con `gap-2`. Las archivadas se ven con el filtro «Estado»: no hay interruptor propio |
| Resultados | `OrganizationsTable` sobre `CollectionView` de `ui-suite` (vistas de tabla, galería y compacta, con columnas elegibles) y `ResultCount` | Cabecera `--table-header`; en `medium` se ocultan nombre comercial, roles y fecha. Estado con `PartyStatusTag` compacta (24 dp); el código es el enlace que cubre la fila; orden con `SortableHeaderCell` y `aria-sort`; `<caption>`. En espera, `SkeletonRows` |
| Lista (`compact`) | `OrganizationCardList` sobre `CardList` de `ui-suite` | Elementos planos separados por un divisor, sin borde de tarjeta; título `body-large-emphasized`, que es el enlace; estado con etiqueta compacta |
| Paginación | `Pagination` de `mdm-app` (`common/Pagination.tsx`) desde `medium` | `compact` usa el botón tonal «Cargar más», de 20 en 20 hasta 100. `Pagination` no está en `ui-suite` ([§5.3](#53-componentes-a-proponer-para-ui-suite)) |
| Acción primaria | `primaryAction` de `PageHeader` con icono `add` | Botón relleno en la cabecera desde `medium`; FAB extendido abajo a la derecha en `compact`, que no se contrae al desplazar. Solo para quien puede registrar; si está bloqueada, `GuardedButton` con su motivo |

**Por tamaño.** `compact`: cabecera, búsqueda, chips, lista, «Cargar más», FAB. `medium`: tabla reducida. `expanded`, `large` y `extra-large`: tabla completa. **No hay lista-detalle en `large`**, aunque [UX-MDM-001 §5.2](./especificacion-ux-mdm-001.es.md#52-adaptación-por-tamaño-de-ventana) la prevé: la ficha siempre se abre como página.

### 3.3 P-MDM-02 — Ficha de la organización

| Pieza | Componente | Anatomía y tokens |
| :--- | :--- | :--- |
| Volver | `BackLink` de `mdm-app` a «Socios de negocio», en todos los tamaños | Sobre la cabecera de la ficha |
| Cabecera | Composición sin tarjeta, sobre `surface` | `h1` código; razón social · nombre comercial en `body-large`; fila con `PartyStatusTag` `size="regular"` (32 dp), identificador primario y roles vigentes en `body-medium` `on-surface-variant`, `gap-2`. A la derecha, `ActionMenu` de icono con nombre accesible «Acciones», en todos los tamaños |
| Avisos de estado | `PartyStateNotice` (`InlineNotice`) bajo la cabecera | `warning` si `Suspended`, con «Activar»; `neutral` si `Archived` o `Merged` ([§2.5](#25-otros-elementos-con-estado)) |
| Secciones | _Primary tabs_ (`Tabs`, desplazables) | Datos generales, Identificadores, Roles, Unidades de negocio, Establecimientos, Contactos, Relaciones e Historial. Unidades de negocio, Contactos y Relaciones dependen del permiso y de la fuente de datos: con `mdm-api` detrás aún no figuran ([G-741](../../GAPS.md)). «Referencias externas» dejó de ser pestaña el 2026-12-03 (`party-page-model.ts`): `ExternalReferencesPanel` existe pero ninguna pantalla lo monta. Indicador `primary` de 3 dp; contador opcional («Roles (3)»). Cada panel `role="tabpanel"` |
| Datos generales | _List_ de pares etiqueta-valor (`dl`) | Etiqueta `body-small` `on-surface-variant`, valor `body-large`; dos columnas desde `expanded`; auditoría en `body-small`. Suma la clasificación y la ubicación |
| Identificadores, Roles, Relaciones | `CollectionView` en `medium` o más; lista de tarjetas delineadas en `compact` | `SectionToolbar`: interruptor (`Switch`) de filtro («Mostrar vencidos», «Mostrar históricos», «Solo vigentes») a la izquierda y botón tonal con la acción a la derecha («Asignar rol»); `ActionMenu` de icono por fila con `aria-label` que nombra el objeto. Estado con etiqueta compacta (§2) |
| Establecimientos | `EstablishmentsPanel`: `SecondaryTabs` de `ui-suite` «Activos · Inactivos · Cerrados · Todos» + **lista-detalle** en `expanded` o más | Lista de 360 dp (`--mdm-establishment-list-width`) con elementos de dos líneas de 72 dp como mínimo, el elegido con `aria-current`; detalle con `dl` de la dirección. Las referencias externas del establecimiento se ven ahí solo con el simulador. En `compact` y `medium`, tarjetas con su menú |
| Historial | `HistoryPanel`: lista (`ul`) en línea de tiempo | Elemento de 56 dp: icono `history` 24 dp `on-surface-variant`, texto `body-medium`, fecha `body-small` `tabular-nums`; solo lectura, con un aviso `info` de que el historial es parcial ([G-565](../../GAPS.md)) |
| Acciones deshabilitadas por estado | Botón con `aria-disabled="true"` + texto de apoyo visible `body-small` | En suspendida, «Asignar rol» y «Abrir establecimiento» quedan deshabilitados con su explicación (UX §5.4); en el menú, `MenuItem.disabled` con `reason` |

**Por tamaño.** `compact`: cabecera apilada, pestañas desplazables, tarjetas, acción de sección como botón tonal (no FAB). `medium`: tablas reducidas. `expanded` o más: tablas completas y lista-detalle en Establecimientos.

### 3.4 P-MDM-03 — Nueva organización

| Pieza | Componente | Anatomía y tokens |
| :--- | :--- | :--- |
| Apoyo inicial | Párrafo `body-medium` con enlace `primary` «Buscar» | Sobre el formulario |
| Resumen de errores | `ErrorSummary` de `ui-suite` (`patterns/ErrorSummary.tsx`), con lista de enlaces a los campos | Al inicio; recibe el foco al enviar con errores (`attempt`) |
| Grupos | `fieldset` + `legend` `title-medium` | «Datos», «Identificador primario», «Roles iniciales (opcional)» y, solo sin `mdm-api` detrás, «Ubicación»; `gap-6` entre grupos |
| Campos | `TextField` (código, razón social, nombre comercial, valor), `SelectField` (país, esquema, tipo de rol, empresa del rol), `DateField` (vigente desde, desde, hasta) | Delineados de 56 dp, `radius-xs`, etiqueta persistente, texto de apoyo o error `body-small` con icono `error`. Obligatorio en la etiqueta («(obligatorio)»); `DateField` con selector acoplado desde `medium` y modal en `compact` |
| Filas de roles iniciales | Composición: tipo + empresa del grupo + desde + hasta + `IconButton` `close` «Quitar el rol {tipo}» | La empresa es un `SelectField` con «Todas las empresas» por omisión; no aparece si el tenant tiene una sola ni con el tipo «Empresa del grupo» ([D-074](../../DECISIONS.md#decisiones-locales)). Botón de texto `add` «Agregar otro rol» |
| Duplicado `409` | `InlineNotice` `warning` sobre el grupo identificador, con la organización encontrada y dos botones de texto | «Abrir organización existente», «Corregir identificador» |
| Acciones | Botón relleno «Registrar» (único de la vista) y botón de texto «Cancelar» | `compact`: barra inferior fija de 80 dp `surface-container` con «Registrar»; `expanded` o más: al final del formulario, alineados a la derecha |

**Por tamaño.** `compact` y `medium`: una columna de hasta 840 dp. `expanded` o más: dos columnas iguales (Datos e Identificador a la izquierda; Roles iniciales a la derecha), `gap-6`.

### 3.5 Diálogos y hojas (D-MDM-01 a D-MDM-14)

Todos se construyen con `ModalDialog` de `ui-suite` (`<dialog>` nativo: foco atrapado, `Escape`, retorno al disparador, resto `inert`), a través de `FormSheet` y `ConfirmDialog` de `mdm-app` (`src/libs/mdm-app/src/presentation/common/dialogs`). La variante sale del tamaño de ventana, no del diálogo:

| Tipo de diálogo | `compact` | `medium` a `extra-large` | Anatomía |
| :--- | :--- | :--- | :--- |
| Formulario (D-MDM-01 a 07, salvo 03) | `variant="full-screen"`: barra de 64 dp con `IconButton` `close` a la izquierda, título `title-large-emphasized` y botón de texto «Guardar» a la derecha | `variant="side-sheet"` (≤ 400 dp, `surface-container-low`, `radius-lg` interior, `shadow-level-1`), acciones fijas al pie con borde `outline-variant`: «Cancelar» (texto) y la acción (relleno) | Campos con `--field-background` del contenedor; resumen de errores al inicio; `InlineNotice` de D-MDM-14 al inicio si hay `412` |
| Confirmación (D-MDM-03 y 08 a 13) | `variant="basic"` | `variant="basic"` | `surface-container-high`, `radius-xl`, `p-6`, `shadow-level-3`; título `headline-small` en forma de pregunta; cuerpo `body-medium` `on-surface-variant`; campos de fecha y motivo cuando el contrato los recibe; acciones: «Cancelar» (texto, foco inicial) y verbo exacto. Terminales (03 y 08 a 12): `DangerButton`, la variante `danger` de `Button`, con `error` / `on-error` (6,46:1 claro y 7,72:1 oscuro, [UI-SIL-001 §3.3](especificacion-ui-sistema-diseno-sil-001.es.md#33-contraste-calculado-wcag-22)); D-MDM-13 (reversible): botón relleno `primary` |

| ID | Componentes del cuerpo |
| :--- | :--- |
| D-MDM-01 Editar nombres | `dl` de solo lectura (código, tipo, identificadores); `TextField` razón social (contador 200) y nombre comercial |
| D-MDM-02 Agregar identificador | `SelectField` país y esquema; `TextField` valor; `DateField` desde; casilla «Es primario»; casilla condicional «Reemplaza al primario actual» con el valor vigente en `body-medium` (aparece con `aria-live="polite"`) |
| D-MDM-03 Vencer identificador | `ConfirmDialog`, no formulario. Valor en `body-large` `tabular-nums`; `DateField` «Vence el»; `TextAreaField` motivo (opcional) |
| D-MDM-04 Asignar rol | `SelectField` tipo (C-02); `DateField` desde y hasta; `InlineNotice` `warning` de solape calculado con los roles cargados |
| D-MDM-05 Abrir o editar establecimiento | `fieldset` «Establecimiento» (código, tipo con C-03, nombre, anexo SUNAT solo en Perú (D-100), casilla «Principal» con aviso que nombra al principal actual) los propósitos, y la dirección: la de un sitio ya registrado (`SiteChoice`, [ADR-MDM-003](../../reference/architecture/adrs/MDM-003-la-ubicacion-es-un-maestro-del-tenant.es.md)) o una propia con `autocomplete`; en `side-sheet` el formulario es largo: cabecera y pie fijos, cuerpo desplazable |
| D-MDM-06 Nueva relación | `SelectField` tipo (C-04); `RadioGroup` del sentido («ACME es matriz de…»); `PartyPicker`, sobre el `AsyncCombobox` de `mdm-app`, con búsqueda en el servidor (P-01); `DateField` desde y hasta |
| D-MDM-07 Vincular referencia | Grupo de radio «Objeto» (la organización o un establecimiento no cerrado); `ExternalKeyFields`: sistema, instancia, tipo de objeto y clave. Sin la pestaña de referencias, la ficha no ofrece abrirlo |
| D-MDM-08 a 12 | Ver la tabla de confirmaciones de [UX-MDM-001 §5.6](./especificacion-ux-mdm-001.es.md#56-diálogos-y-hojas); el prerrequisito visible es un `InlineNotice` `neutral` dentro del cuerpo; `DateField` «Termina el» en 10 y 11; `TextAreaField` motivo solo en 10 y 11 (y en 03) |
| D-MDM-13 Suspender | Lista `body-medium` de las cuatro acciones que quedan deshabilitadas |
| D-MDM-14 La organización cambió | No es un diálogo: `InlineNotice` `error` con `announce` dentro del formulario abierto y dos botones de texto «Recargar y revisar» y «Descartar mis cambios» |

### 3.6 Resumen por tamaño de ventana

| Clase | Navegación | P-MDM-01 | P-MDM-02 | P-MDM-03 | Formularios | Confirmaciones |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `compact` | Barra superior con menú que abre el cajón; sin barra inferior | Lista, «Cargar más», FAB | Listas de tarjetas, pestañas desplazables | Una columna, barra inferior con «Registrar» | `full-screen` | `basic` |
| `medium` | Riel contraído de `SystemFrame` | Tabla reducida | Tablas reducidas | Una columna | `side-sheet` | `basic` |
| `expanded` | Riel desplegado de `SystemFrame` | Tabla completa | Tablas completas; lista-detalle en Establecimientos | Dos columnas | `side-sheet` | `basic` |
| `large` | Riel desplegado de `SystemFrame` | Igual que `expanded` | Igual que `expanded` | Dos columnas | `side-sheet` | `basic` |
| `extra-large` | Riel desplegado de `SystemFrame` | Igual que `expanded` | Igual que `expanded` | Dos columnas | `side-sheet` | `basic` |

P-MDM-04 sigue la misma pauta: tarjetas en `compact`, tabla reducida en `medium` y tabla completa desde `expanded` ([§3.7](#37-p-mdm-04--tipos-de-rol)).

### 3.7 P-MDM-04 — Tipos de rol

Catálogo `PartyRoleType` administrable ([D-046](../../DECISIONS.md#decisiones-locales); [UX-MDM-001 §5.7](./especificacion-ux-mdm-001.es.md#57-p-mdm-04--tipos-de-rol), US-MDM-014). Sin tokens nuevos. Código: `src/libs/mdm-app/src/presentation/features/role-types`.

```mermaid
flowchart TD
  A["SystemFrame: destino Tipos de rol activo"] --> B["PageHeader: h1 Tipos de rol + ayuda + botón tonal Nuevo tipo de rol"]
  B --> C["ListSearchBar + Switch Mostrar inactivos"]
  C --> D["ResultCount: N tipos de rol"]
  D --> E{"Tamaño"}
  E -- "compact" --> F["Lista de tarjetas con ActionMenu"]
  E -- "medium" --> G["Tabla reducida: sin EDIFACT, identificador fiscal ni naturaleza"]
  E -- "expanded o más" --> H["Tabla completa de siete columnas + ActionMenu por fila"]
  B --> I["CatalogDialogSheet Nuevo tipo de rol / Editar"]
  H --> J["ConfirmDialog Desactivar / Reactivar"]
```

| Pieza | Componente | Anatomía y tokens |
| :--- | :--- | :--- |
| Encabezado | `PageHeader` de `suite-header` dentro de `ListPage` | `h1`, ayuda ⓘ y botón tonal «Nuevo tipo de rol», que solo ve quien administra |
| Búsqueda y filtro | `ListSearchBar` y `Switch` «Mostrar inactivos» | Sobre la lista |
| Recuento | `ResultCount` de `ui-suite` (`role="status"`) | «13 tipos de rol» |
| Tabla (`medium` o más) | `CollectionView` de `ui-suite` | Siete columnas en `expanded`: código, nombre con su descripción, UN/EDIFACT 3035, tipos de parte, «Exige identificador fiscal», naturaleza y estado, más la de acciones. En `medium` se ocultan EDIFACT, identificador fiscal y naturaleza. El código abre la hoja de edición o, para quien solo consulta, `DetailsSheet` |
| Tarjetas (`compact`) | Lista de tarjetas con nombre accesible «Tipos de rol» | Los mismos datos que la tabla, etiqueta de estado y `ActionMenu` de icono |
| Estado | `RoleTypeStatusTag`, sobre `ActiveStatus` de `ui-suite` | «Activo» o «Inactivo»: el estado se lee por el texto |
| Acciones por fila | `ActionMenu` de icono `more_vert` con `aria-label` «Más acciones del tipo de rol {nombre}» | «Editar» y «Desactivar» o «Reactivar»; no se pinta para quien solo consulta. El foco vuelve al botón del menú al cerrar el diálogo |
| Alta y edición | `CatalogDialogSheet`, sobre `FormSheet` (`full-screen` en `compact`, `side-sheet` desde `medium`) | En el alta, `TextField` «Código» con foco inicial y ayuda que muestra cómo se guardará (`OPERADOR_PORTUARIO`); en la edición, el código como texto `body-large` y el foco en «Nombre». `TextField` nombre (200), `TextAreaField` descripción con contador (500), `TextField` UN/EDIFACT 3035 (2, en mayúsculas), `fieldset` «Tipos de parte admitidos (obligatorio)» con dos `Checkbox` y su error en `body-small` `error`, `Checkbox` «Exige identificador fiscal vigente» con descripción y `RadioGroup` de naturaleza. Resumen de errores al inicio; `409` y `422` en su campo; `412` con `VersionConflictNotice` y el texto del tipo de rol |
| Desactivar y reactivar | `ConfirmDialog` `basic`, tono `primary` (reversible) | Título en pregunta, nombre y código en `body-large` `on-surface`, efecto en `body-medium`: al desactivar, que los roles existentes se conservan; foco inicial en «Cancelar»; `412` y `409` con `WriteNotice` |

## 4. Estados interactivos y de carga, error, vacío, sin permiso y solo lectura

### 4.1 Estados interactivos (capas de estado)

Se derivan de las capas de [UI-SIL-001 §3.9](especificacion-ui-sistema-diseno-sil-001.es.md#39-capas-de-estado) (`--md-sys-state-*-opacity` de `theme.css`), nunca de un color por control. MDM no añade estados.

| Componente | Enabled | Hover (8 %, solo `hover: hover`) | Focused (10 % + anillo 3 dp `secondary`) | Pressed (10 %) | Disabled (12 % / 38 %) | Otros |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Botón relleno, tonal, de texto, FAB | Rol de la variante | Capa `currentColor` | Capa + anillo a 2 dp | Capa | Contenedor `on-surface` 12 %, texto 38 %; `aria-disabled` si debe conservar el foco y explicar el motivo | _Loading_: `aria-busy`, «Guardando…», sin perder el foco |
| Botón de error (confirmaciones terminales) | `error` / `on-error` | Capa `on-error` | Capa + anillo | Capa | Igual | — |
| Fila de tabla y tarjeta de lista | `surface` | Capa `on-surface` 8 % | Anillo **hacia dentro** (`outline-offset: -3px`) sobre el enlace que cubre la fila | Capa 10 % | No aplica | **Seleccionada** (lista-detalle): `secondary-container` / `on-secondary-container`, no capa |
| Pestaña | Etiqueta `on-surface-variant` | Capa | Capa + anillo | Capa | No aplica | **Activa**: etiqueta `primary`, indicador `primary` 3 dp, `aria-selected="true"` |
| `FilterChip` | Borde `outline`, texto `on-surface-variant` | Capa | Capa + anillo | Capa | 12 % / 38 % | **Aplicado**: `secondary-container`, icono `check`, valor visible |
| Campo de texto, selector, fecha | Borde 1 dp `outline` | Borde `on-surface` | Borde 2 dp `primary`, etiqueta `primary` | — | Borde 12 %, texto 38 % | **Error**: borde 2 dp `error`, icono y mensaje; **cambiado** (D-MDM-01, 05 al editar): borde 2 dp `primary` |
| `Switch`, casilla, radio | Rol M3 | Capa en el asa | Capa + anillo | Capa | 12 % / 38 % | **Seleccionado**: `primary` con icono |
| `ActionMenu` (elemento) | `on-surface` sobre `surface-container` | Capa | Capa + anillo | Capa | Texto 38 % + `reason` visible como segunda línea | — |
| `Tag` | — | — | — | — | — | No interactiva: sin capa ni foco |

**Selector de fecha acoplado** (`DateField` desde `medium`). Sigue los tokens del componente `md.comp.date-picker.docked` de M3 ([`_md-comp-date-picker-docked.scss`](https://github.com/material-components/material-web/blob/main/tokens/versions/v0_192/_md-comp-date-picker-docked.scss) de Material Web, consultado el 2026-12-18):

| Token de M3 | Valor de M3 | Implementación en `src/libs/ui-suite/src/DateField.tsx` |
| :--- | :--- | :--- |
| `container-color` | `surface-container-high` | `bg-surface-container-high` |
| `container-shape` | `corner-large` (16 dp) | `rounded-lg` (`--md-sys-shape-corner-lg`, 1rem) |
| `container-elevation` | `level3` | `shadow-level-3` |
| `container-width` × `container-height` | 360 × 456 dp | 360 dp de ancho (`w-90`) y 412 dp de alto: el panel no lleva fila de botones, porque elegir un día lo cierra. Reserva seis semanas y no cambia de alto al pasar de mes |
| `date-container` | 48 × 48 dp | Celda y área pulsable de 48 × 48 dp |
| `date-state-layer` | 40 × 40 dp | Círculo visible de 40 dp (`size-10`) |
| Texto de días y de fechas | `body-large` | `text-body-large` |

En `compact` el selector es modal y usa `ModalDialog` (forma `radius-xl`, `shadow-level-3`), como los diálogos de §3.5. La prueba «el selector acoplado lleva los tokens de M3» de `src/libs/ui-suite/src/fields-m3.test.tsx` guarda la forma, la elevación y el color ([G-366](../../GAPS-backlog.md)); «el selector acoplado mide lo que M3», las medidas ([G-719](../../GAPS.md)). El panel se alinea al inicio del campo y, si así se saldría de la ventana, al final. En el modal los días son de 40 dp, como en `md.comp.date-picker.modal`.

### 4.2 Estados de carga, error, vacío, sin permiso y solo lectura

| Componente clave | Cargando | Error | Vacío | Sin permiso | Solo lectura |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Tabla o lista de P-MDM-01 | `SkeletonRows` del alto final; la búsqueda sigue activa | `LoadError` (`InlineNotice` `error` + «Reintentar»); nunca lista parcial como completa | `EmptyState` `placement="page"` con las cuatro variantes de [UX-MDM-001 §6.4](./especificacion-ux-mdm-001.es.md#64-estados-vacíos); `announce` si viene de buscar o filtrar | Sin acción de alta; la lista se lee igual | No aplica |
| Cabecera de P-MDM-02 | `Skeleton` de código, nombre y etiqueta | `LoadError` bajo el enlace «Socios de negocio»; `404` con su texto | — | Acciones no concedidas **ocultas**; `403` del servidor → `InlineNotice` `error` con el texto de UX §6.1 | `Archived`/`Merged`: sin acciones de escritura; aviso `neutral` |
| Pestaña de sección | `Skeleton` del panel; `LoadingBar` | `InlineNotice` `error` **solo en ese panel** + «Reintentar»; el resto de la ficha sigue | `EmptyState` `placement="sheet"` con su acción si la persona puede | Sin botón tonal de alta ni menú de fila | Sin botón ni menú por fila; filas terminales sin menú |
| Botón de acción de sección | — | — | — | Oculto | Oculto; si la Party está `Suspended` y la acción está bloqueada, **deshabilitado con texto de apoyo visible** |
| Formulario (P-MDM-03, D-MDM-01 a 07) | Catálogos: `MasterDataSelect`/`SelectField` con «Cargando opciones…»; acción principal deshabilitada hasta tenerlos | Catálogo: `InlineNotice` `error` + «Reintentar». Envío: resumen de errores + error en el campo; `409` de negocio en su campo o en aviso; `412` → D-MDM-14 | — | No se ofrece; por dirección, `EmptyState` sin permiso + «Volver a Socios de negocio» | — |
| Envío de formulario | Botón principal en _loading_ (`aria-busy`), campos `readOnly` (no `disabled`, para no perder el foco ni el contraste) | Ver fila anterior | — | `403` → aviso en el formulario, borrador conservado | — |
| Confirmación terminal | Botón de error en _loading_ | `InlineNotice` `error` dentro del diálogo; el diálogo no se cierra | — | — | — |
| Snackbar de éxito | — | **Nunca** para errores | — | — | — |
| Combobox de D-MDM-06 (`AsyncCombobox`) | «Buscando…» dentro de la lista (`aria-busy`) | Opción no seleccionable «No pudimos buscar. Reintentar» | «Ninguna organización coincide…» (UX §6.4) | — | — |

**Ocultar no es control de acceso.** La matriz rol × acción de [UX-MDM-001 §2.2](./especificacion-ux-mdm-001.es.md#22-matriz-rol--acción) es **SUPUESTO** ([SU-MDM-02](./especificacion-ux-mdm-001.es.md#81-supuestos)); la UI la usa solo para no ofrecer lo que no se puede hacer. El servidor decide (ADR-0165) y todo `403` se pinta aunque la UI hubiera ofrecido la acción.

## 5. Inventario de componentes

Rutas relativas a la raíz del repositorio. Los componentes compartidos viven en `src/libs/ui-suite` (paquete `@suite/ui`) y se importan desde el índice de la lib (`src/libs/ui-suite/src/index.ts`); el marco y la cabecera de página, en `src/libs/suite-header` (`@suite/header`). Una lib de sistema no importa otra (frontera de [D-026](../../DECISIONS.md#decisiones-locales) aplicada por `@nx/enforce-module-boundaries`): lo genérico se **promueve** a `ui-suite` (§5.3).

### 5.1 Reutilizados de `ui-suite`

| Componente | Ruta | Uso en MDM | Props que usa MDM | ARIA ya resuelto |
| :--- | :--- | :--- | :--- | :--- |
| `Button`, `IconButton` | `src/libs/ui-suite/src/Button.tsx` | Acciones y botón de fila. El FAB lo pinta `PageHeader` con `fabStyles` | `variant` (`filled`, `tonal`, `outlined`, `text`, `danger`), `pending`, `aria-label` en `IconButton` | Objetivo 48 dp por `::after`; `type="button"` por defecto |
| `GuardedButton` | `src/libs/ui-suite/src/Guarded.tsx` | Acción bloqueada que conserva el foco | — | Motivo visible al enfocar o pulsar |
| `TextField`, `SelectField`, `TextAreaField` | `src/libs/ui-suite/src/Fields.tsx` | Formularios | `label`, `help`, `error`, `required`, `changed`, `max` | `label` asociada, `aria-invalid`, `aria-describedby` al apoyo o error |
| `DateField` | `src/libs/ui-suite/src/DateField.tsx` | Vigencias, «Vence el», «Termina el» | `label`, `value`, `onValueChange`, `error`, `help` | Selector acoplado o modal; escritura `dd/mm/aaaa` |
| `MasterDataSelect`, `MultiMasterDataField` | `src/libs/ui-suite/src/MasterDataField.tsx`, `MultiMasterDataField.tsx` | Catálogos en los formularios. `MasterDataField` está obsoleto en la lib: no usarlo en código nuevo | `options`, `loading`, `error` | Combobox del APG (ARIA 1.2) |
| `Tag` | `src/libs/ui-suite/src/Tag.tsx` | Todas las etiquetas de §2 | `tone`, `icon` o `renderIcon`, `size`, `onSelected` | Texto como significado; icono `aria-hidden` |
| `InlineNotice` | `src/libs/ui-suite/src/InlineNotice.tsx` | Avisos de suspendida, archivada, duplicado, solape, `412` | `severity`, `title`, `actions`, `announce` | Con `announce`, `role="alert"` si es `error` y `role="status"` en las demás; palabra de gravedad |
| `ModalDialog` | `src/libs/ui-suite/src/ModalDialog.tsx` | D-MDM-01 a 13 | `variant` (`basic`, `side-sheet`, `full-screen`, `bottom-sheet`), `title`, `actions`, `focusTitle` | `<dialog>` nativo, `aria-labelledby`, foco atrapado, `Escape`, retorno |
| `SnackbarProvider`, `useSnackbar` | `src/libs/ui-suite/src/Snackbar.tsx` | Éxitos de §5.6 de UX | `show({ text, action })` | Región `role="status"` siempre presente |
| `EmptyState` | `src/libs/ui-suite/src/EmptyState.tsx` | Vacíos de UX §6.4 y sin permiso | `icon`, `title`, `action`, `placement`, `announce` | Icono decorativo; `role="status"` con `announce` |
| `LoadingBar`, `Skeleton` | `src/libs/ui-suite/src/Loading.tsx` | Carga de página y de sección | `subject` | Texto de carga accesible |
| `LoadError` | `src/libs/ui-suite/src/LoadError.tsx` | Errores de lectura | `subject`, `error`, `onRetry` | Aviso de error con reintento |
| `ActionMenu`, `SelectionMenu` | `src/libs/ui-suite/src/ActionMenu.tsx` | «Acciones» de la cabecera, menú por fila | `label`, `items` (`MenuItem` con `disabled` y `reason`) | Patrón de menú del APG; `Escape` devuelve el foco |
| `FilterChip`, `ChoiceChip`, `InputChip` | `src/libs/ui-suite/src/FilterChip.tsx`, `ChoiceChip.tsx` | «Rol», «Estado», país e identificador aplicados | `label`, `options`, `selection` | `aria-expanded`; `Escape` cierra el menú |
| `Switch` | `src/libs/ui-suite/src/Switch.tsx` | «Mostrar vencidos», «Mostrar históricos», «Mostrar inactivos», «Solo vigentes» | `label`, `description`, `active`, `onChange` | `role="switch"` con `aria-checked` |
| `Tabs` | `src/libs/ui-suite/src/Tabs.tsx` | Secciones de P-MDM-02 | `label`, `items` (con `count`), `value`, `baseId`; `tabId`, `panelId` | `tablist`/`tab`/`tabpanel`, flechas |
| `SecondaryTabs` | `src/libs/ui-suite/src/SecondaryTabs.tsx` (`@suite/ui` 1.15.0) | Filtros segmentados de Establecimientos, Contactos, Unidades de negocio, Sedes de llenado y asignaciones de servicio | `label`, `items`, `value`, `onChange`, `panelId`, `baseId`; `secondaryTabId` | Igual que `Tabs`; indicador de 2 dp a todo el ancho de la pestaña |
| `Checkbox`, `RadioGroup`, `CheckboxControl`, `RadioControl` | `src/libs/ui-suite/src/Checkbox.tsx`, `RadioGroup.tsx`, `selection-control.tsx` | Casillas y grupos de opción de los formularios (D-MDM-02, 05, 06 y 07) | `label`, `checked`, `onChange`, `description`, `error`; `legend`, `options`, `value`; `halo`, `invalid` | `input` nativo con `label` o `fieldset`/`legend`; anatomía de M3 (18 dp `xs`, círculo de 20 dp, capa de estado de 40 dp) |
| `SearchBar`, `ListSearchBar`, `AdvancedSearchFrame` | `src/libs/ui-suite/src/SearchBar.tsx`, `patterns/ListSearchBar.tsx`, `patterns/AdvancedSearchFrame.tsx` | Búsqueda y opciones de búsqueda de las listas (§3.2, §3.7) | — | Ver §3.2 |
| `ListPage`, `ResultCount`, `CollectionView`, `CardList`, `SortableHeaderCell`, `SkeletonRows` | `src/libs/ui-suite/src/patterns` (`ListPage.tsx`, `collection-view/CollectionView.tsx`, `CardList.tsx`, `DataTable.tsx`, `SkeletonRows.tsx`) | Páginas de lista, tablas, tarjetas y su espera | — | `role="status"` en el recuento; `aria-sort` en la cabecera |
| `ErrorSummary` | `src/libs/ui-suite/src/patterns/ErrorSummary.tsx` | Resumen de errores de los formularios | `errors` (`fieldId`, `label`, `message`), `title`, `attempt` | Recibe el foco con cada intento; enlaces a los campos |
| `DetailsSheet`, `ActiveStatus` | `src/libs/ui-suite/src/patterns/DetailsSheet.tsx`, `ActiveStatus.tsx` | Detalle de solo lectura y estado activo o inactivo de los catálogos | — | — |
| `Icon` | `src/libs/ui-suite/src/Icon.tsx` | Iconos de §2 | `name` | `aria-hidden` por defecto. Los cinco con † en §2 los dibuja `MdmIcon` |
| `TABLE_STYLES` | `src/libs/ui-suite/src/table-styles.ts` | Todas las tablas | `wrapper`, `table`, `headerRow`, `headerCell`, `row`, `cell`, `rowLink`, `secondaryLine` | Enlace que cubre la fila |
| `useWindowSizeClass`, `useDisclosure`, `useDocumentTitle`, `formatCivilDate`, `formatDateTime` | `src/libs/ui-suite/src/use-window-size-class.ts`, `use-disclosure.ts`, `use-document-title.ts`, `format.ts` | Variante por tamaño, apertura de diálogos, título del documento, fechas `es-PE` | — | `useDocumentTitle` cumple WCAG 2.4.2 |

### 5.2 Componentes nuevos en `mdm-app`

Composiciones de dominio en `src/libs/mdm-app/src/presentation` (identificadores en inglés, [D-025](../../DECISIONS.md#decisiones-locales)). Ninguna introduce color ni medida: solo componen los de §5.1. Las firmas completas están en el código.

| Componente | Dónde o props principales | ARIA y comportamiento |
| :--- | :--- | :--- |
| `PartyStatusTag` | `status: PartyStatus`, `size` | `Tag` con el mapa de §2.1 |
| `RoleStatusTag` | `role: { status, isCurrent, validFrom, validTo }`, `today` | `Tag` con la derivación de §2.2 (función pura `roleDisplayState` en `domain/`) |
| `EstablishmentStatusTags` | `establishment: { isActive, isClosed, isPrincipal, closedAt }` | Una o dos `Tag` (§2.3), en una `span` sin rol |
| `SyncStatusTag` | `syncStatus: SyncStatus` | `Tag` con el mapa de §2.4 |
| `OrganizationsTable` | `features/organizations` | `CollectionView` con `<caption>`, `aria-sort` en la columna ordenada y el código como enlace que cubre la fila |
| `OrganizationCardList` | `features/organizations` | `CardList` con el título como enlace y «Cargar más» |
| `IdentifierFields`, `SearchOptionsDialog` | `features/organizations` | País, esquema y valor dentro de «Opciones de búsqueda» |
| `PartyHeader` | `party`, `roleNames`, `actions` | `h1` con el código; `ActionMenu` de icono |
| `PartyStateNotice` | `party`, `onActivate`, `activating` | `InlineNotice` `warning` o `neutral` (persistente al cargar) |
| `SectionToolbar` | `filter`, `action` (disponible o bloqueada, con su motivo) | La acción bloqueada conserva el foco y su motivo es texto visible |
| `IdentifiersTable`, `RolesTable`, `RelationshipsTable` | En `IdentifiersPanel`, `RolesPanel` y `RelationshipsPanel` | `CollectionView` desde `medium`; `ActionMenu` por fila con nombre «Más acciones del rol Cliente»; en `compact`, tarjetas |
| `EstablishmentsPanel` | `features/party` | Pestañas secundarias + lista con `aria-current` y detalle |
| `HistoryPanel` | `party`, `roleNames`, `today` | `<ul>` de hechos derivados de la ficha ([G-565](../../GAPS.md)) |
| `OrganizationForm` (P-MDM-03) | En `NewOrganizationPage.tsx`; campos en `OrganizationFields.tsx` | `fieldset`/`legend`; `ErrorSummary` enfocado al enviar; conserva el borrador |
| `RenameDialog`, `AddIdentifierDialog`, `AssignRoleDialog`, `EstablishmentDialog`, `NewRelationshipDialog`, `LinkReferenceDialog` | `features/party/dialogs` | Sobre `FormSheet`, con la variante por tamaño; D-MDM-14 al recibir `412` |
| `ExpireIdentifierDialog`, `ArchiveDialog`, `CloseEstablishmentDialog`, `TerminateRoleDialog`, `EndRelationshipDialog`, `UnlinkReferenceDialog`, `SuspendDialog` | `features/party/dialogs` | Sobre `ConfirmDialog` |
| `FormSheet`, `ConfirmDialog`, `CatalogDialogSheet` | `common/dialogs`; `ConfirmDialog` con `tone` `danger` o `primary` | `ModalDialog`; en la confirmación, foco inicial en «Cancelar» |
| `AsyncCombobox`, `Pagination`, `MdmIcon`, `BackLink` | `common` | Locales de `mdm-app` (§5.3) |
| `VersionConflictNotice` (D-MDM-14) | `onReload`, `onDiscard`, `busy`, `text` | `InlineNotice` `error` con `announce` |

### 5.3 Componentes a proponer para `ui-suite`

Genéricos, sin dominio de MDM ni de SIL. Lo que sigue pendiente vive hoy en `mdm-app` ([G-580](../../GAPS.md), [G-581](../../GAPS.md), [G-583](../../GAPS.md)).

| Componente | Hoy | Falta |
| :--- | :--- | :--- |
| `SearchBar`, `ErrorSummary` | Hecho: `src/libs/ui-suite/src/SearchBar.tsx` y `patterns/ErrorSummary.tsx` (§5.1) | — |
| `Pagination` | `src/libs/mdm-app/src/presentation/common/Pagination.tsx` | Promoverlo ([G-580](../../GAPS.md)) |
| `Checkbox`, `RadioGroup`, `SecondaryTabs` | Hecho (§5.1) | — |
| Combobox con búsqueda en el servidor | `onTextChange` y `matchedIds` en `src/libs/ui-suite/src/master-data-combobox.tsx`; D-MDM-06 sigue con `AsyncCombobox` de `mdm-app` | Decidir si `AsyncCombobox` se retira |
| Variante de `Tag` sobre selección | Hecho: `onSelected` ([§2.6](#26-contraste-verificado), [G-582](../../GAPS.md)) | — |
| Iconos `merge`, `star`, `link_off`, `sync`, `sync_problem` | En `MdmIcon.tsx` de `mdm-app`; `pause`, `inventory_2` y `link` ya están en `Icon.tsx` | Añadirlos a `Icon.tsx` ([G-581](../../GAPS.md); el origen en sprite oficial es [G-234](../../GAPS.md)) |
| `ListDetailLayout` | No existe; lo necesita un solo sitio de este documento, `EstablishmentsPanel` | Decidir si se comparte ([G-583](../../GAPS.md)) |

## 6. Accesibilidad verificable

Criterios **binarios** (se cumple o no) que concretan [UX-MDM-001 §7](./especificacion-ux-mdm-001.es.md#7-accesibilidad) por componente. WCAG 2.2 AA es el piso; el objetivo táctil es 48 × 48 dp con 8 dp de separación (ADR-0110). Son la **meta**: que el código los cumpla no se ha medido criterio a criterio ([G-587](../../GAPS.md)). La columna «Cómo» indica la prueba: **A** automática (Vitest + Testing Library o Playwright con axe), **M** manual (teclado y lector de pantalla; no planificada aún, [G-569](../../GAPS.md)).

| ID | Componente | Criterio (sí o no) | WCAG | Cómo |
| :--- | :--- | :--- | :--- | :--- |
| AC-01 | Toda etiqueta de estado | El estado se entiende con el color desactivado: tiene texto visible y el icono es `aria-hidden` | 1.4.1 | A |
| AC-02 | Toda etiqueta de estado | Sus pares miden ≥ 4,5:1 (texto) y ≥ 3:1 (icono y borde) en claro y oscuro, incluida la fila seleccionada (§2.6) | 1.4.3, 1.4.11 | A (ampliar `contrast.test.ts`) |
| AC-03 | `OrganizationsTable` y tablas de sección | Tiene `<caption>`, cada cabecera es `th scope="col"` y la columna ordenada lleva `aria-sort` | 1.3.1 | A |
| AC-04 | Fila de tabla y tarjeta | La fila entera es un objetivo ≥ 48 dp de alto con un único elemento enfocable (el enlace del código) | 2.5.8, 2.1.1 | A |
| AC-05 | Fila y tarjeta enfocadas | El anillo de foco (≥ 3:1) se ve completo: se dibuja hacia dentro y no lo recorta el contenedor | 2.4.7, 2.4.11 | M |
| AC-06 | Barra superior, barra inferior de «Registrar» y FAB | Con teclado, ningún control enfocado queda tapado por ellos (`scroll-padding` reservado) | 2.4.11 | M |
| AC-07 | `IconButton` de fila | Su nombre accesible incluye el objeto («Más acciones del rol Cliente») | 2.5.3, 4.1.2 | A |
| AC-08 | `Tabs` de P-MDM-02 | Las flechas, `Inicio` y `Fin` mueven la pestaña; solo la activa está en el orden de tabulación; cada panel tiene `aria-labelledby` | 2.1.1, 4.1.2 | A |
| AC-09 | `ModalDialog` (formularios) | Al abrir, el foco va al primer campo; `Tab` no sale del diálogo; `Escape` cierra (pide confirmación si hay cambios) | 2.4.3, 2.1.2 | A |
| AC-10 | `ModalDialog` (confirmaciones terminales) | El foco inicial está en «Cancelar», no en la acción destructiva | 3.3.4 | A |
| AC-11 | Todo diálogo y hoja | Al cerrarse, el foco vuelve al disparador; si este ya no existe, al `h2` de la sección | 2.4.3 | A |
| AC-12 | Hoja inferior de opciones de búsqueda | Se cierra con un botón y con `Escape`, no solo arrastrando | 2.5.7 | A |
| AC-13 | Campos de formulario | Cada campo tiene `label` visible asociada; el obligatorio lo dice en la etiqueta además de `required` | 1.3.1, 3.3.2 | A |
| AC-14 | Campos con error | Llevan `aria-invalid="true"`, `aria-describedby` al mensaje, icono y texto que dice cómo corregir | 3.3.1, 3.3.3 | A |
| AC-15 | `ErrorSummary` | Al enviar con errores recibe el foco y cada enlace lleva al campo | 3.3.1, 2.4.3 | A |
| AC-16 | Búsqueda por identificador sin resultado → P-MDM-03 | País, esquema y valor llegan escritos | 3.3.7 | A |
| AC-17 | D-MDM-14 | Tras `412` el borrador sigue en los campos y el aviso se anuncia con `role="alert"` | 3.3.7, 4.1.3 | A |
| AC-18 | Resultados de P-MDM-01 y filtros de sección | El número de resultados se anuncia en `role="status"` sin mover el foco | 4.1.3 | A |
| AC-19 | `Snackbar` | Se anuncia por la región `status`; ningún error se comunica solo por snackbar | 4.1.3 | A |
| AC-20 | Acción bloqueada por suspensión | Lleva `aria-disabled="true"` y su motivo es **texto visible** enlazado con `aria-describedby`, no solo _tooltip_ | 1.4.13, 3.3.2 | A |
| AC-21 | Acción no concedida | No se pinta; si el servidor responde `403`, se muestra el mensaje de UX §6.1 | — (ADR-0165) | A |
| AC-22 | Todas las pantallas a 320 px CSS | Sin desplazamiento horizontal (en `compact` no hay tablas) | 1.4.10 | A (Playwright) |
| AC-23 | Todas las pantallas al 200 % de zoom | Etiqueta y valor de los campos no se solapan; las etiquetas de estado no se cortan sin `title` | 1.4.4 | M |
| AC-24 | Lista-detalle de Establecimientos (`expanded` o más) | El orden del DOM es lista → detalle; el detalle es una `region` con nombre; la elegida lleva `aria-current` | 1.3.2, 4.1.2 | A |
| AC-25 | Dirección del establecimiento | Los campos llevan `autocomplete` (`address-line1`, `address-line2`, `postal-code`, `country`) | 1.3.5 | A |
| AC-26 | Hojas, diálogos, pestañas y carga con `prefers-reduced-motion: reduce` | Solo fundido; el indicador de pestaña no se desliza; `Skeleton` no late; `LoadingBar` estática con «Cargando…» | 2.3.3 | A |
| AC-27 | Cada pantalla | Tiene un único `h1` y título de documento propio (`useDocumentTitle`) | 2.4.2, 2.4.6 | A |
| AC-28 | Todo objetivo táctil (chips, casillas, interruptores, botones de icono) | Mide ≥ 48 × 48 dp con ≥ 8 dp de separación | 2.5.8 | A |
| AC-29 | P-MDM-01 a 03 con NVDA o VoiceOver (escritorio) y TalkBack o VoiceOver (móvil), en `compact` y `expanded` | Se completa US-MDM-001, 003 y 007 sin ver la pantalla | Conjunto | M |

## 7. Desviaciones de M3, supuestos y gaps

### 7.1 Desviaciones

| ID | Desviación | Respecto de | Motivo |
| :--- | :--- | :--- | :--- |
| DV-01 | La tabla de datos es una composición con tokens | M3 (no tiene componente de tabla) | Heredada de UI-SIL-001 §4.7 ([G-136](../../GAPS.md)) |
| DV-02 | `success` y `warning` son colores personalizados provisionales | Paleta de ADR-0228 §2.6 (`Borrador`) | Heredada ([G-123](../../GAPS.md), [G-231](../../GAPS.md)); MDM los usa en `ready` y `attention` |
| DV-03 | El aviso de organización archivada usa `InlineNotice` `neutral` (`surface-container-low`) en lugar de `surface-container-highest` | UX-MDM-001 §5.4 | El componente compartido define una sola superficie neutra; añadir una variante sería un token de uso nuevo sin necesidad: la distinción la da el texto. Se propone corregir UX en su próxima versión (**SUPUESTO [SU-UI-MDM-04](#72-supuestos)**) |
| DV-04 | La etiqueta `outline` cambia su borde a `on-secondary-container` sobre fila seleccionada | UI-SIL-001 §4.8 | Contraste 2,93:1 en oscuro (§2.6); `onSelected` de `Tag` ([G-582](../../GAPS.md), cerrado) |
| DV-05 | El interruptor (`Switch` de `ui-suite`) usa un paso de 2 dp (`px-0.5`, el relleno entre el borde de la pista y el asa) | Escala de espaciado de 4 dp (§1, reglas heredadas) | Es la geometría de M3, no una medida propia: pista de 52 × 32 dp con borde de 2 dp y asa de 16 dp en reposo y de 24 dp activa, que solo encajan con pasos de 2 dp. La excepción es única y declarada: `GRID_EXCEPTIONS` de `src/libs/ui-tokens/src/hygiene.test.ts` exime solo `libs/ui-suite/src/Switch.tsx` y la prueba de la rejilla sigue rechazando pasos de 2 dp en cualquier otro archivo ([G-600](../../GAPS-backlog.md)) |

No hay desviaciones de M3 propias de MDM: forma, elevación, movimiento y tipografía se usan como en el sistema compartido. La forma expresiva de M3 Expressive no se adopta, como en SIL ([G-237](../../GAPS.md)).

### 7.2 Supuestos

| ID | Supuesto | Dónde se usa | Gap |
| :--- | :--- | :--- | :--- |
| SU-UI-MDM-01 | Un token de componente local de `mdm-app` (ancho de panel de 360 dp) es aceptable sin pasar por `ui-tokens` | §1, §3.3 | [G-583](../../GAPS.md) |
| SU-UI-MDM-02 | Un rol `Active` vencido y no terminado no es una anomalía que pida atención (`quiet`, no `attention`) | §2.2 | [G-560](../../GAPS.md) |
| SU-UI-MDM-03 | ~~MDM aporta un solo destino de navegación en la primera entrega y el shell de la suite no pinta barra inferior con un destino~~ **Sustituido el 2026-10-24:** MDM usa el riel compartido `SystemFrame` ([G-584](../../GAPS.md), cerrado) | §3.1, §3.6 | [G-584](../../GAPS.md) |
| SU-UI-MDM-04 | El aviso de archivada en `surface-container-low` cumple la intención de UX (el texto distingue, no el tono) | §2.5, DV-03 | — |
| SU-UI-MDM-05 | El literal de `status` del rol es `Terminated`, tomado de DOM-MDM-002 §4.4; el contrato no enumera los valores de `status` del rol | §2.2 | [G-585](../../GAPS.md) |
| SU-UI-MDM-06 | La densidad cómoda es la de MDM (filas de 48 y 56 dp); no hay investigación con las personas de uso | §3.2, §3.3 | [G-236](../../GAPS.md) |
| SU-UI-MDM-07 | Los textos de las etiquetas de §2 («Pendiente de sincronizar», «Falló la sincronización», «Fuera de vigencia · venció el …») son propuesta de diseño sin validar | §2 | [G-560](../../GAPS.md) |

### 7.3 Gaps propuestos

Propuestos por la versión 0.1.0 en el rango G-580 a G-589. Su estado vigente está en [GAPS-backlog.md](../../GAPS-backlog.md); aquí, lo que el código muestra el 2026-12-31.

| Gap | Resumen |
| :--- | :--- |
| [G-580](../../GAPS.md) | `SearchBar` y `ErrorSummary` ya están en `ui-suite`; queda `Pagination`, local en `mdm-app` |
| [G-581](../../GAPS.md) | `pause`, `inventory_2` y `link` ya están en `Icon.tsx`; quedan `merge`, `star`, `link_off`, `sync` y `sync_problem`, que dibuja `MdmIcon` |
| [G-582](../../GAPS.md) | La etiqueta `outline` sobre una fila seleccionada mide 2,93:1 en oscuro. **Cerrado:** `Tag` ofrece `onSelected` y `contrast.test.ts` comprueba el par que usa |
| [G-583](../../GAPS.md) | No hay regla sobre dónde viven los tokens de componente propios de un sistema (`mdm-app`) ni componente `ListDetailLayout` compartido para el _canonical layout_ lista-detalle de M3 |
| [G-584](../../GAPS.md) | El shell de la suite no definía la navegación de un sistema con un solo destino. **Cerrado:** `SystemFrame` (§3.1) |
| [G-585](../../GAPS.md) | El contrato de Party no enumera los valores de `status` del rol (`Active`, `Suspended`, `Terminated`) ni del establecimiento; la UI los toma del modelo de dominio. **Cerrado** |
| [G-586](../../GAPS-backlog.md) | Faltaban `Checkbox`, `RadioGroup`, pestañas secundarias y combobox con búsqueda en el servidor. **Cerrado el 2026-12-18:** los cuatro están en `ui-suite` (§5.1) |
| [G-587](../../GAPS.md) | Los criterios AC-01 a AC-29 no tienen pruebas automáticas ni plan de pruebas manuales en `mdm-app`; complementa [G-569](../../GAPS.md) con la parte automática (axe, contraste, foco) |

## 8. Historial de cambios

| Versión | Fecha | Autor | Cambio |
| :--- | :--- | :--- | :--- |
| 0.2.12 | 2027-01-01 | aarroyo, con Claude Code | §3.4: cada rol inicial del alta puede elegir su empresa del grupo ([D-074](../../DECISIONS.md#decisiones-locales), [G-736](../../GAPS.md)) |
| 0.2.11 | 2026-12-31 | aarroyo, con Claude Code | §1 a §5 y §7 contrastados con `src/libs`, que manda sobre el texto: sin referencias a `ui-sil` ni a `sil-app`; P-MDM-01 sin lista-detalle ni FAB en el riel; P-MDM-02 sin la pestaña «Referencias externas»; P-MDM-04 sobre `CollectionView`; estados de la Party en masculino; contrastes de §2.6 recalculados; componentes de §5 con su nombre real. §6 no se midió ([G-587](../../GAPS.md)). Cierra [G-718](../../GAPS.md) ([D-113](../../DECISIONS.md#decisiones-locales)) |
| 0.2.5 | 2026-12-22 | aarroyo, con Claude Code | §3.1: el grupo «Catálogos» suma «Monedas» (`receipt_long`, `/mdm/monedas`); la ficha del país suma su configuración regional; «Unidades de medida», la columna «Equivale a»; y «Conexiones» ofrece el socio de negocio con un rol por entidad ([D-067 y D-068](../../DECISIONS.md#decisiones-locales)). Las fechas con hora se ven según el navegador |
| 0.2.10 | 2026-12-31 | aarroyo, con Claude Code | §4.1: el selector de fecha acoplado toma las medidas de M3 (360 dp de ancho, celdas de 48 dp con círculo de 40 dp) y se alinea al final del campo cuando no cabe; cierra [G-719](../../GAPS.md) |
| 0.2.9 | 2026-12-29 | aarroyo, con Claude Code | «Inquilinos» se retira del simulador: sin `mdm-api` no figura en el riel ni se abre ([D-084](../../DECISIONS.md#decisiones-locales)) |
| 0.2.8 | 2026-12-29 | aarroyo, con Claude Code | «Inquilinos», con `mdm-api`: lista y ficha de los tenants reales en solo lectura, sin alta, y «Empresa del inquilino» en la ficha del propio ([D-082](../../DECISIONS.md#decisiones-locales)) |
| 0.2.7 | 2026-12-29 | aarroyo, con Claude Code | §3.1: «Inquilinos» (`grid_view`, `/mdm/inquilinos`) entra en «Partes», junto a «Socios de negocio» ([D-081](../../DECISIONS.md#decisiones-locales)) |
| 0.2.6 | 2026-12-23 | aarroyo, con Claude Code | §3.1: el grupo «Catálogos» suma «Configuración regional» (`schedule`, `/mdm/configuracion-regional`) antes de «Monedas»; la ficha del país deja de llevarla ([D-070](../../DECISIONS.md#decisiones-locales)) |
| 0.2.4 | 2026-12-22 | aarroyo, con Claude Code | §3.1: grupos del riel. «Studio» pasa a «Configuración» y queda con «Conexiones» (la marca y los inquilinos se administran en el Studio de la suite); el antiguo «Configuración» pasa a «Catálogos», y «Comunicación y red» sale del menú ([D-061 a D-064](../../DECISIONS.md#decisiones-locales)) |
| 0.2.3 | 2026-12-18 | Agente `organizacion-dev-frontend` | §4.1 suma los tokens del selector de fecha acoplado de M3 (`surface-container-high`, `corner-large`, `level3`); el panel de `DateField` pasa de `rounded-xl` y `shadow-level-2` a `rounded-lg` y `shadow-level-3`; cierra [G-366](../../GAPS-backlog.md) y registra [G-719](../../GAPS.md) por el tamaño del contenedor |
| 0.2.2 | 2026-12-18 | Agente `organizacion-dev-frontend` | §7.1 suma DV-05: el paso de 2 dp del interruptor como excepción declarada a la escala de 4 dp, acotada por `GRID_EXCEPTIONS` de `hygiene.test.ts`; cierra [G-600](../../GAPS-backlog.md) |
| 0.2.1 | 2026-12-18 | Agente `organizacion-dev-frontend` | §5: `ui-sil` ya no existe y las rutas pasan a `src/libs/ui-suite`. §5.1 suma `SecondaryTabs` (promovido de `mdm-app` en `@suite/ui` 1.15.0), `Checkbox`, `RadioGroup` y los controles de selección de M3 `CheckboxControl` y `RadioControl` (G-365), y la búsqueda en el servidor de `MasterDataField`; §5.3 marca como hechos esos cuatro componentes y §7.3 cierra [G-586](../../GAPS-backlog.md) |
| 0.2.0 | 2026-10-24 | Agente `organizacion-dev-frontend` | §3.1: el riel suma el destino «Tipos de rol» (`list_alt`). §3.7 nueva: anatomía de P-MDM-04 «Tipos de rol» (D-046) por tamaño de ventana, con tabla, tarjetas, etiqueta de estado activo e inactivo, formulario de alta y edición y confirmaciones de desactivar y reactivar; sin tokens ni componentes nuevos |
| 0.1.2 | 2026-10-24 | aarroyo, con el agente `organizacion-dev-frontend` | §3.1, §3.2 y §3.6: MDM ya tiene riel. Usa el marco común `SystemFrame` de `suite-header`, el mismo que SIL (decisión del propietario dentro de ADR-0245 D4.1): riel con «Organizaciones» y el FAB «Nueva organización» solo para analista y responsable; P-MDM-01 deja de pintar su propio FAB. Sustituye a SU-UI-MDM-03 y cierra G-584 |
| 0.1.1 | 2026-10-24 | aarroyo | Aprobada por el propietario como base de la implementación de `mdm-app` contra el mock ([D-044](../../DECISIONS.md#decisiones-locales), paso 4) |
| 0.1.0 | 2026-10-24 | aarroyo, con el agente `organizacion-ui` | Versión inicial: relación con `ui-tokens` y `ui-sil` sin tokens de sistema nuevos; mapeo de estados de Party, rol, establecimiento, referencia externa, identificador y relación a tono, icono y texto con contraste calculado (hallazgo de 2,95:1 en fila seleccionada oscura); anatomía de P-MDM-01 a 03 y D-MDM-01 a 14 por tamaño de ventana; estados interactivos y de carga, error, vacío, sin permiso y solo lectura; inventario de 19 entradas reutilizadas de `ui-sil`, 18 composiciones nuevas en `mdm-app` y 10 propuestas para `ui-sil`; criterios AC-01 a AC-29; desviaciones DV-01 a 04, supuestos SU-UI-MDM-01 a 07 y gaps G-580 a G-587 |

---

<p align="center">
  <strong>© Organización S.A.</strong> · RUC 20100412447 · Operador Logístico Aduanero desde 1978
</p>
