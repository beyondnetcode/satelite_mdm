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

## Usuarios de prueba

Uno por rol de MDM, y el superadministrador de la suite; se eligen en el menú «Usuarios de prueba» del acceso. No hay clave: no hay autenticación real hasta integrar UMS ([G-124](../../../GAPS.md)).

| Usuario | Rol | Sede |
| :--- | :--- | :--- |
| `rosa.medina` | Analista de datos maestros | Callao |
| `jorge.paredes` | Responsable de MDM | Callao |
| `lucia.ramos` | Integrador del ERP | Callao |
| `carlos.vega` | Consultor (solo lectura) | Piura |
| `marta.quispe` | Responsable del catálogo geográfico | Callao |
| `admin.plataforma` | Responsable de MDM | Callao y Piura |

## Organización desde la suite y sede

El lanzador de la suite abre MDM con el tenant en la dirección: `/mdm/organizaciones?tenant=DOUKAST` ([D-056](../../../DECISIONS.md#decisiones-locales)). Sin sesión, el acceso se abre con ese tenant fijo; con una sesión de otro tenant, pide entrar de nuevo; un código desconocido se ignora. Tenants del mock: `ORG`, `ACME`, `DEMO` y los de la suite (`DOUKAST`, `UNIMAR`, `ALICORP`, `GLORIA`, `RANSA`, `ACEROS_AREQUIPA`). No es un inicio de sesión único ([G-663](../../../GAPS.md)).

Quien tiene perfil en varias sedes elige la sede en el acceso y la cambia después en «Tu sesión», en el menú de la cuenta.

`?sim=lento|vacio|error` en la dirección fuerza los estados de carga, vacío y error del mock.

## Estructura

| Archivo | Qué hace |
| :--- | :--- |
| `src/app/App.tsx` | Sesión, avisos y enrutador |
| `src/app/AppRoutes.tsx` | `/acceso`, `/mdm/*` con guarda de sesión y del parámetro `tenant`, y el resto a `/mdm/organizaciones` |
| `src/app/SignInPage.tsx` | Acceso mock propio |
| `src/app/MdmHost.tsx` | Construye el `SystemContext` (con `selectProfile`: el cambio de sede), la cabecera común con «Tu sesión» (sin notificaciones) y el tema del sistema, y monta MDM |
| `src/session/` | Usuarios de prueba, creación, lectura y escritura de la sesión |

Sin selector de tema ni notificaciones: eran servicios de la Shell ([G-649](../../../GAPS.md)). El marco común (`SystemFrame`) aún muestra la marca «Suite» ([G-648](../../../GAPS.md)).
