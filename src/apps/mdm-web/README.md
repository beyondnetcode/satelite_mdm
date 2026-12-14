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

Uno por rol de MDM; se eligen en el menú «Usuarios de prueba» del acceso. No hay clave: no hay autenticación real hasta integrar UMS ([G-124](../../../GAPS.md)).

| Usuario | Rol | Sede |
| :--- | :--- | :--- |
| `rosa.medina` | Analista de datos maestros | Callao |
| `jorge.paredes` | Responsable de MDM | Callao |
| `lucia.ramos` | Integrador del ERP | Callao |
| `carlos.vega` | Consultor (solo lectura) | Piura |
| `marta.quispe` | Responsable del catálogo geográfico | Callao |

`?sim=lento|vacio|error` en la dirección fuerza los estados de carga, vacío y error del mock.

## Estructura

| Archivo | Qué hace |
| :--- | :--- |
| `src/app/App.tsx` | Sesión, avisos y enrutador |
| `src/app/AppRoutes.tsx` | `/acceso`, `/mdm/*` con guarda de sesión, y el resto a `/mdm/organizaciones` |
| `src/app/SignInPage.tsx` | Acceso mock propio |
| `src/app/MdmHost.tsx` | Construye el `SystemContext`, la cabecera común (sin notificaciones) y el tema del sistema, y monta MDM |
| `src/session/` | Usuarios de prueba, creación, lectura y escritura de la sesión |

Sin selector de tema ni notificaciones: eran servicios de la Shell ([G-649](../../../GAPS.md)). El marco común (`SystemFrame`) aún muestra la marca «Suite» ([G-648](../../../GAPS.md)).
