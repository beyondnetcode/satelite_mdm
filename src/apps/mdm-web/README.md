# mdm-web — MDM autónomo

> **Estado:** prototipo contra mock | **Fase:** 3 — Construcción | **Decisión:** [D-051](../../../DECISIONS.md#decisiones-locales)

Anfitrión propio de MDM: lo hace funcionar **sin la Shell de la suite**. Inicia sesión con un mock propio, guarda la sesión en `sessionStorage` (`mdm.sesion.v1`) con la forma del contrato `SuiteSession` y monta la entrada de MDM (`mdmModule.Entry` de `@mdm/app`) en `/mdm/*`, con las mismas URLs que tendría dentro de la Shell.

## Cómo ejecutarlo

Desde `src/` (Node 24):

```bash
npm ci
npm run dev:mdm-web                       # http://127.0.0.1:4200
npx nx run-many -t typecheck lint test build
npx nx run mdm-web:e2e                    # Playwright + axe en compact, medium y expanded
```

Para reproducir el CI en local sin pasos manuales ([G-272](../../../GAPS.md)):

- **`npm ci`, no `npm install`**, también sobre un `node_modules` previo: instala exactamente el `package-lock.json` (con `npm install` llegó a faltar `@nx/eslint-plugin`, que sí está en el lockfile).
- **Navegador de los E2E:** `npx playwright install chromium` descarga el Chromium de Playwright. Donde no se pueden descargar navegadores, `PW_CHANNEL=msedge` (o `chrome`) usa el instalado en el equipo: `PW_CHANNEL=msedge npx nx run mdm-web:e2e`. Sin la variable se usa el Chromium de Playwright, como en el CI.
- **Pruebas en paralelo:** cada proyecto guarda la caché de Vitest aparte (`node_modules/.vitest-cache/<proyecto>`, ver [`vitest.config.ts`](../../vitest.config.ts)), así que `npx nx run-many -t test` en paralelo no choca con `ENOTEMPTY`.

## Usuarios de prueba

Cada persona es de un tenant, con el mismo usuario que en la suite ([D-056](../../../DECISIONS.md#decisiones-locales)); el menú «Usuarios de prueba» del acceso muestra solo las del tenant elegido y el acceso rechaza a las de otro. No hay clave: no hay autenticación real hasta integrar UMS ([G-124](../../../GAPS.md)).

| Tenant | Usuario | Rol | Sede |
| :--- | :--- | :--- | :--- |
| `DOUKAST` | `rosa.medina` | Analista de datos maestros | Callao |
| `DOUKAST` | `carlos.vega` | Consultor (solo lectura) | Piura |
| `DOUKAST` | `gabriela.rios` | Consultor (solo lectura) | Callao |
| `DOUKAST` | `admin.plataforma` | Analista de datos maestros | Callao y Piura |
| `DOUKAST` | `jorge.paredes` | Responsable de MDM | Callao |
| `DOUKAST` | `lucia.ramos` | Integrador del ERP | Callao |
| `DOUKAST` | `marta.quispe` | Responsable del catálogo geográfico | Callao |
| `ACME` | `monica.aguilar`, `fernando.rivas`, `veronica.llanos` | Como `rosa.medina`, `carlos.vega` y `gabriela.rios` | Ídem |
| `ALICORP` | `lucia.medina`, `ricardo.paredes`, `irene.vargas` | Ídem | Ídem |
| `GLORIA` | `elena.castro`, `miguel.flores`, `martin.quispe` | Ídem | Ídem |
| `RANSA` | `natalia.cruz` | Como `gabriela.rios` | Callao |

### Entrar sin pantalla de acceso (desarrollo)

```bash
npm run dev:mdm-web:directo                                  # entra como jorge.paredes (Responsable de MDM, DOUKAST)
VITE_MDM_DEV_USER=carlos.vega npm run dev:mdm-web:directo    # o como otra persona de la tabla
```

Solo funciona en el servidor de desarrollo; ningún build lo incluye. Al cerrar sesión se ve el acceso de siempre, para cambiar de persona; al recargar sin haber elegido otra, vuelve a entrar solo.

## Organización desde la suite y sede

El lanzador de la suite abre MDM con el tenant en la dirección: `/mdm/business-partners?tenant=DOUKAST` ([D-056](../../../DECISIONS.md#decisiones-locales)). Sin sesión, el acceso se abre con ese tenant fijo; con una sesión de otro tenant, pide entrar de nuevo; un código desconocido se ignora. Tenants del mock: los de la suite (`DOUKAST`, el primero del acceso, `ACME`, `ALICORP`, `GLORIA`, `RANSA`, `ACEROS_AREQUIPA`) y, para las pruebas, `ORG`, `ACME` y `DEMO`, sin personas en el acceso (`DEMO` solo tiene las del [prototipo de niveles de acceso](#prototipo-niveles-de-acceso-con-ums)). No es un inicio de sesión único ([G-663](../../../GAPS.md)).

Quien tiene perfil en varias sedes elige la sede en el acceso y la cambia después en «Tu sesión», en el menú de la cuenta.

`?sim=lento|vacio|error` en la dirección fuerza los estados de carga, vacío y error del mock.

## Prototipo: niveles de acceso con UMS

Simula cómo MDM aplica el modelo final de acceso de la suite (`AA-SSM-004` v1.0.0, D-030 de `satelite_ssm`): el token solo dice quién es la persona y de qué tenant; los roles los responde el UMS del tenant, si lo contrató. Es solo front y todo simulado. Solo existe con el acceso de prueba: el build de producción no lo incluye y `scripts/build-seguro.mjs` lo comprueba en `dist/`.

```bash
npm run dev:mdm-web -- --port 4233        # http://127.0.0.1:4233/sign-in → «Probar el prototipo»
```

«Probar el prototipo» entra al tenant `DEMO` (Demo Logística) como Ana Torres en «Todas las sedes», sin UMS. El panel «Mi acceso en MDM (simulado)», a la derecha (en pantallas compactas, un diálogo), elige persona y sede, activa «UMS contratado» o simula que el UMS del tenant no responde, y muestra:

- el token simulado (`aud`, `tenant_id`, `sub` y `name`), sin rol, sede ni permisos;
- la consulta al UMS del tenant y lo que responde;
- las funciones que MDM concede con la suma de roles, y los roles que valen en cada sede. La sede no filtra los datos: MDM segmenta solo por tenant (D-059).

MDM lo aplica en vivo. Sin `PARTIES_EDIT`, «Nuevo socio de negocio» queda deshabilitado. `BRANCHES_VIEW` y `BRANCHES_EDIT` solo se ven en el panel: aún no abren ninguna pantalla ([D-084](../../../DECISIONS.md#decisiones-locales)). El motivo y qué hacer van en el tooltip. El menú solo ofrece lo que el rol deja leer.

| Persona | Sin UMS | Con UMS |
| :--- | :--- | :--- |
| Ana | Todo MDM (`OPERATOR`, el predeterminado) | Todo MDM: no tiene asignaciones |
| Bruno | Suspendido | `VIEWER` en todo el tenant y `tr-analista-sedes` en Callao |
| Carla | Suspendida | `EDITOR` en Lima Centro y `tr-auditor` en Paita |
| Diego | Sin acceso | Sin acceso |

Sin UMS, quien tenía asignaciones queda suspendido: el rol predeterminado le daría más de lo que tenía. Con UMS, si no responde, MDM deniega.

Si el servidor de desarrollo de la shell de SSM responde, los roles, las asignaciones y la contratación salen de su consola de UMS. La dirección se cambia con `VITE_PROTO_UMS_TENANT_URL`.

Los datos son los de la especificación común a SSM, UMS y MDM (`src/access-prototype/access-data.ts`). MDM real aún autoriza por sus seis roles fijos, no por funciones de manifiesto ([G-695](../../../GAPS.md)).

## De dónde salen los datos

| Cómo se abre | Socios de negocio, tipos de rol y tipos de documento | Resto de MDM |
| :--- | :--- | :--- |
| Con la sesión del gateway (`VITE_MDM_SESSION=gateway`, el entorno local de la suite) | `mdm-api`, por `/api/mdm` | Simulador |
| Autónomo, con el acceso de prueba o sin credenciales | Simulador | Simulador |

El corte es por área: esas pantallas tienen su propio cliente y su propia caché ([`party-api.ts`](../../libs/mdm-app/src/application/party-api.ts)), así que nunca se juntan datos reales y de ejemplo. Con `mdm-api` no se pinta lo que aún no guarda: contactos, relaciones, unidades de negocio, lugares de llenado, referencias externas y ubicación propia. La ciudad y la región de un establecimiento se escriben como texto, y los dos catálogos son de solo lectura ([G-741](../../../GAPS.md)).

## Estructura

| Archivo | Qué hace |
| :--- | :--- |
| `src/app/App.tsx` | Sesión, avisos y enrutador |
| `src/app/AppRoutes.tsx` | `/sign-in`, `/mdm/*` con guarda de sesión y del parámetro `tenant`, y el resto a `/mdm/business-partners` |
| `src/app/SignInPage.tsx` | Acceso mock propio |
| `src/app/MdmHost.tsx` | Construye el `SystemContext` (con `selectProfile`: el cambio de sede), la cabecera común con «Tu sesión» (sin notificaciones) y el tema del sistema, y monta MDM |
| `src/session/` | Usuarios de prueba, creación, lectura y escritura de la sesión |
| `src/access-prototype/` | Prototipo de niveles de acceso: datos de la especificación, modelo del token, sesión, panel «Mi acceso en MDM» y anfitrión (solo con el acceso de prueba) |

Sin selector de tema ni notificaciones: eran servicios de la Shell ([G-649](../../../GAPS.md)). El marco común (`SystemFrame`) aún muestra la marca «Suite» ([G-648](../../../GAPS.md)).
