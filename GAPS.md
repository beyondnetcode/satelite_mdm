# GAPS.md — organizacion-mdm

> **Estado:** Activo | **Propietario:** Organización S.A. | **Regla:** S-20
> **Pendientes:** 14 · **En curso:** 0 · **Cerrados:** 2 · **Total:** 16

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
| G-729 | **Los valores multipaís de MDM están sin confirmar y casi todos son de solo lectura.** `mdm-api` ya guarda y sirve monedas, configuración regional y equivalencia de unidades ([D-069](./DECISIONS.md#decisiones-locales)). Falta: (1) que el responsable de MDM confirme los valores cargados de nueve países, que salen de la «Región» de SSM; (2) alta y baja de monedas, y edición de la equivalencia de una unidad; (3) los países sin declarar, que ya se pueden agregar en «Configuración regional» ([D-070](./DECISIONS.md#decisiones-locales)) | Alta | Media | Pendiente | SDLC-Construccion | `Mdm.Infrastructure.Migrations.SqlServer/ReferenceSeed.cs`; `src/libs/mdm-mock/src/regional-seed.ts` | 2026-12-22 |
| G-730 | **Quedan supuestos de Perú en MDM.** (1) La unidad de medida lleva `sunatCode`: el código tributario de otro país no tiene dónde ir. (2) El formulario del servicio solo ofrece Perú para el tratamiento tributario, y los catálogos de afectaciones y detracciones son peruanos. (3) El país por omisión de un servicio y de la muestra de «Conexiones» es una constante (`DEFAULT_COUNTRY`). **Hecho (2026-12-23):** una sede nueva nace en el país que el tenant eligió en la suite ([D-070](./DECISIONS.md#decisiones-locales)) | Alta | Media | Pendiente | SDLC-Diseno | `src/libs/mdm-contracts/src/services.ts`; `src/libs/mdm-app/src/domain/service-form.ts`; `ServiceFields.tsx` | 2026-12-22 |
| G-723 | **Las pruebas e2e de Playwright no cargan: «No tests found».** `fixtures.ts` importa la sesión de MDM, que arrastra `@material/material-color-utilities` 0.4.0; su `color_spec_2025.js` importa `./dynamic_color` sin extensión y Node no lo resuelve (Vite sí). Afecta a los dos archivos, `mdm.spec.ts` y `branding.spec.ts`, así que ningún cambio de MDM pasa hoy por e2e ni por axe en el navegador. Separar de `fixtures.ts` lo que arrastra el generador de color, o parchear el paquete | Media | Baja | Pendiente | SDLC-Validacion | `npx playwright test -c apps/mdm-web/playwright.config.ts --list` (2026-12-22): `Cannot find module …/dynamiccolor/dynamic_color`; `src/apps/mdm-web/e2e/fixtures.ts` | 2026-12-22 |
| G-724 | **La pantalla «Inquilinos» de MDM queda sin sitio definitivo.** [D-064](./DECISIONS.md#decisiones-locales) la saca del menú, pero sigue abriéndose por su dirección a todo rol con `tenant.read`, y con `tenant.maintain` aún permite dar de alta un inquilino. Falta decidir si se retira, si queda solo para el personal de la plataforma o si se reduce a los datos y sedes del propio tenant; depende de que el alta viva solo en la suite (D-033 de `satelite_ssm`) y de la conciliación de [G-313](./GAPS-backlog.md). El rol de prototipo «Analista de sedes» empieza en ella y se queda sin menú | Media | Media | Pendiente | SDLC-Diseno | `src/libs/mdm-app/src/presentation/MdmRoutes.tsx` (ruta `inquilinos`); `mdm-access.ts` (`mdmHomePath`); prueba en `shell/MdmShell.test.tsx` | 2026-12-22 |
| G-726 | **Lo que falta de las tablas de proyección de «Conexiones» ([D-066](./DECISIONS.md#decisiones-locales)).** (1) El SQL de MySQL y de Oracle no se ha ejecutado, solo el de PostgreSQL 17 y SQL Server 2022; el de MySQL pide la 8.0.19 o posterior. (2) Que MDM las cree en la base del tenant es simulado: necesita servidor, credencial cifrada, salida controlada y auditoría. (3) Decidir si MDM también debe llenar las tablas o solo crearlas, como ahora. (4) Si el dataset cambia, no se genera el `alter table`: solo se avisa. (5) La proyección del tenant que ya usa la suite nombra su referencia `SsmTenantParentId`; el formato del propietario daría `ParentTenantSsmId`: decidir si se renombra. (6) Los catálogos que solo tienen código necesitan un UUID propio en MDM | Media | Media | Pendiente | SDLC-Construccion | `src/libs/mdm-app/src/domain/projection-tables.ts`; `TablesPanel.tsx`; `application/connection-samples.ts` (`uidOf`) | 2026-12-22 |
| G-728 | **Un rol que crea el tenant no tiene su propia entidad en «Conexiones» ([D-067](./DECISIONS.md#decisiones-locales)).** Solo los 14 roles de la carga inicial tienen evento, tabla y nombre en inglés; los que se añaden en «Tipos de rol» viajan en `currentRoleTypeCodes` del socio de negocio. Falta decidir cómo nombrar su evento y su tabla sin que un cambio de código rompa a quien los consume | Media | Media | Pendiente | SDLC-Diseno | `src/libs/mdm-app/src/domain/connection-catalog.ts` | 2026-12-22 |
| G-731 | **El «hoy» de las reglas de MDM es el de Lima.** `limaToday` decide si un rol, un identificador o una tarifa está vigente y propone la fecha de los formularios; para un tenant de otro país debe ser el día de su zona horaria. Las fechas que se muestran ya siguen al navegador ([D-061 de `satelite_ssm`](https://github.com/beyondnetcode/satelite_ssm/blob/feat/tenant-maestro-ssm/DECISIONS.md#decisiones-locales)) | Media | Media | Pendiente | SDLC-Construccion | `src/libs/mdm-app/src/domain/field-rules.ts` (`limaToday`); G-575 de [GAPS-backlog.md](./GAPS-backlog.md) | 2026-12-22 |
| G-721 | **«Conexiones» ([D-060](./DECISIONS.md#decisiones-locales)) es un prototipo: ningún sistema del cliente puede consumir MDM todavía.** Falta: (1) API de administración de conexiones, con su base por tenant y su auditoría, en lugar del navegador, que exija el permiso en el servidor; (2) credencial M2M emitida por UMS y borde de API pública; (3) definir y publicar los eventos de cada entidad (hoy solo existen los del inquilino y sus sedes, sin publicar, G-312) y entregarlos por webhook firmado, consulta de cambios y en el Kafka o RabbitMQ del tenant, con reintentos, DLQ, reenvío, pausa automática y dos claves válidas al cambiarla (desde [D-071](./DECISIONS.md#decisiones-locales) el prototipo los simula), credencial cifrada, salida controlada y comprobación en el servidor de que el plan lo incluye (D-055 de `satelite_ssm`); (4) el servidor de las entidades que ofrece: `mdm-api` solo tiene inquilinos y sus sedes, y las 39 del catálogo salen de datos de demostración (G-651); con él, la selección de campos y el recurso de sedes que usan los ejemplos; (5) que `mdm-api` responda con el Result que muestra el prototipo (hoy sus errores son Problem Details sin `isSuccess` y sus respuestas correctas no llevan código; G-217 de `satelite_ssm`); (6) monitoreo con consumo real; (7) confirmar qué rol administra las conexiones (G-654); su opción propia en UMS ya existe («Gestionar conexiones», D-057 de `satelite_ssm`), pero solo la aplica la web | Media | Alta | Pendiente | SDLC-Construccion | `src/libs/mdm-app/src/presentation/features/connections/`; diseño en `satelite_ssm` (PADR-SSM-006, PADR-SSM-008 y G-216) | 2026-12-22 |
| G-732 | **La web de MDM y `mdm-api` aún no coinciden en Geografía y en la configuración regional ([D-069](./DECISIONS.md#decisiones-locales)).** (1) La web deja cambiar la configuración regional a todo el que tiene `regional.approve`; el servidor solo lo admite al tenant interno, así que un tenant cliente vería el botón y recibiría 403. (2) `mdm-api` sirve la ficha del país sin sus códigos oficiales, su escalera territorial ni su vigencia, y solo tres operaciones de los contratos de geografía y servicios: con datos reales, el resto de esas pantallas no funciona. (3) La web en modo real no se ha probado contra estas operaciones; solo se comprobó que sus lectores aceptan las respuestas reales | Media | Alta | Pendiente | SDLC-Construccion | `src/libs/mdm-app/src/presentation/features/country-settings/CountrySettingsPage.tsx`; `Mdm.Presentation/Endpoints/Reference/ReferenceEndpoints.cs` | 2026-12-23 |
| G-718 | Fuera de §5, [UI-MDM-001](./docs/02-diseno/especificacion-ui-mdm-001.es.md) (§1 a §4 y §7) sigue citando `src/libs/ui-sil` y afirmaciones de cuando existía `sil-app` (p. ej. que `SearchBar` o `ErrorSummary` solo viven en `sil-app`, hoy en `ui-suite`); hay que revisarla entera contra `src/libs/ui-suite` y retirar lo obsoleto | Baja | Baja | Pendiente | SDLC-Diseno | — | 2026-12-18 |
| G-719 | El selector de fecha acoplado de [`DateField.tsx`](./src/libs/ui-suite/src/DateField.tsx) mide 320 dp de ancho (`w-80`) con días de 40 dp (`size-10`), y el contenedor de M3 (`md.comp.date-picker.docked`) es de 360 × 456 dp con días de 48 dp; ajustar el tamaño del calendario y su prueba, o declarar la desviación en [UI-MDM-001 §7.1](./docs/02-diseno/especificacion-ui-mdm-001.es.md#71-desviaciones) | Baja | Baja | Pendiente | SDLC-Construccion | — | 2026-12-18 |
| G-722 | **Una prueba de «Naves» falla a veces con la máquina cargada.** «“Corregir el IMO” solo lo ofrece al Responsable de MDM y exige motivo» no encontró la descripción del error una vez, con la suite, el lint, los tipos y las pruebas de `mdm-web` corriendo a la vez; repetida, pasó 3 de 3 sola y 2 de 2 con la suite completa. Causa probable, sin confirmar: comprueba el mensaje sin esperar a que se pinte | Baja | Baja | Pendiente | SDLC-Validacion | `src/libs/mdm-app/src/presentation/features/vessels/VesselsPage.test.tsx:336` | 2026-12-22 |
| G-727 | **«(obligatorio)» sale en español con la interfaz en inglés.** La marca de campo obligatorio de `@suite/ui` está escrita en el componente y no en sus textos traducidos: afecta a todos los formularios de MDM en inglés | Baja | Baja | Pendiente | SDLC-Construccion | `src/libs/ui-suite/src/Fields.tsx` (`RequiredMark`); visto en `/mdm/configuracion/conexiones` en inglés | 2026-12-22 |
| G-725 | **Quien entra directo a MDM puede no ver la marca vigente.** La marca se pide a `ssm-api` por el gateway ([D-065](./DECISIONS.md#decisiones-locales)), y el gateway solo tiene el acceso a SSM de la sesión si la persona pasó por la suite; si no, responde `401` y MDM usa la copia del navegador o, sin copia, el aspecto de la plataforma. No impide trabajar. Falta decidir si el gateway obtiene ese acceso al entrar por cualquier aplicación o si `mdm-api` pide la marca, como hace UMS | Baja | Media | Pendiente | SDLC-Diseno | `src/apps/mdm-web/src/studio/suite-brand.ts` (`fetchSuiteBrand`); prueba en `suite-brand.test.tsx` | 2026-12-22 |
| G-720 | **Cerrar sesión en MDM cerraba también la sesión de la suite** (salía por `/salir`, D-039 de `satelite_ssm`). **Corregido (2026-12-19):** conforme a D-040 de `satelite_ssm`, MDM cierra solo su subsesión en el gateway y vuelve al lanzador con la sesión de la suite viva | Alta | Baja | Cerrado | Arq-Seguridad | `src/apps/mdm-web/src/session/salida-al-lanzador.ts` (`volverALaSuite`); `MdmHost.tsx`; `salida-al-lanzador.test.ts` («cerrar sesión vuelve al lanzador … (D-040)»); `nx run-many -t test typecheck lint -p mdm-web` en verde | 2026-12-19 |
| G-733 | **Tres valores de la entrega por webhook estaban sin decidir y el prototipo usaba una propuesta ([D-071](./DECISIONS.md#decisiones-locales)).** **Cerrado (2026-12-24):** el propietario confirmó que la clave anterior vale 24 horas y el calendario de reintentos (1, 5 y 30 minutos; 2, 6, 12 y 24 horas), y fijó una espera de 15 segundos por respuesta y el aviso de la pausa por correo y en pantalla. Están en PADR-SSM-008 v0.3.3. El correo lo envía la UMS de plataforma (D-064 de `satelite_ssm`); construirlo queda en G-223 de ese repositorio | Baja | Baja | Cerrado | SDLC-Diseno | [D-063 de `satelite_ssm`](https://github.com/beyondnetcode/satelite_ssm/blob/feat/tenant-maestro-ssm/DECISIONS.md#decisiones-locales) y [PADR-SSM-008](https://github.com/beyondnetcode/satelite_ssm/blob/feat/tenant-maestro-ssm/docs/02-diseno/propuesta-adr-eventos-publicos-008.es.md) D4.3 y D5; `src/libs/mdm-app/src/domain/webhook-delivery.ts` | 2026-12-23 |

---

<p align="center">
  <strong>© Organización S.A.</strong> · RUC 20100412447 · Operador Logístico Aduanero desde 1978
</p>
