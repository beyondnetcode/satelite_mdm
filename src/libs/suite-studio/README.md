# @suite/studio

Modelo de configuración **por tenant** de Studio ([D-053](../../../DECISIONS.md#decisiones-locales)). Las soluciones son SaaS
multi-tenant: cada tenant configura su marca, los nodos de comunicación de cada módulo y la simulación de red.

- **Configuración general** (`StudioConfig`): la edita Studio, en la Shell (`satelite_ssm`).
- **Configuración de la aplicación** (`AppConfig`): la edita cada sistema (en MDM, «Configuración de MDM»). Cada sección
  puede heredar de la general.
- `resolveAppSettings` combina las dos con este orden: aplicación → general → valores por omisión.
- `createStudioStore` guarda en un `Storage` (hoy `localStorage`) con una clave por tenant, hasta que exista el servicio
  de configuración ([G-656](../../../GAPS.md)).

Sin React ni dependencias.
