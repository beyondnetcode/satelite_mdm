---
adr: MDM-003
estado: Aceptado
supersede: []
deprecia_reglas: []
ambito_runtime: agnostico
---
# [ADR MDM-003](./MDM-003-la-ubicacion-es-un-maestro-del-tenant.es.md): La ubicación es un maestro del tenant, y las áreas de negocio se definen por sus miembros

<p align="right">
  <img src="https://img.shields.io/badge/ORG%20S.A.-Operador_Log%C3%ADstico_Aduanero-0f3e67?style=for-the-badge&logoColor=white" alt="Organización S.A.">
  <img src="https://img.shields.io/badge/Estado-Aceptado-1b6d2f?style=flat-square" alt="Estado">
  <img src="https://img.shields.io/badge/Versi%C3%B3n-1.2.0-042139?style=flat-square" alt="Versión">
</p>

> Estado: Aceptado
> Fecha: 2026-12-25
> Owner: Arquitectura de la suite (aarroyo)
> Fase relacionada: Diseño
> Amplía: ADR-0266 y ADR-0264, sin sustituirlos
> Aceptación: **local, en este repositorio**, por orden del propietario del 2026-12-25 ([D-076](../../../DECISIONS.md#decisiones-locales)). `organizacion_arch` no existe, así que el paso de S-06 que pedía aceptarlo allí no se puede dar.
> Qué está construido: D1 a D7, y de D11 el evento de la ubicación ([D-077](../../../DECISIONS.md#decisiones-locales)). D10 también, con [ADR-MDM-004](./MDM-004-geocodificacion-con-amazon-location.es.md). **D8 y el evento de áreas están decididos y sin construir.** D9 no pide construir nada: fija que MDM no guarda geometría.

---

## 1. Contexto

**La escena (ilustrativa).** Una empresa tiene un almacén en el Callao. En MDM es el establecimiento de un socio, con su dirección. También es un punto de abastecimiento, con sus coordenadas. En el TMS es un destino, escrito de nuevo. Son tres registros del mismo sitio y nada dice que lo sean. Si el portón cambia de calle, se corrige uno.

**El mecanismo.** ADR-0266 responde a qué territorio pertenece algo: país, distrito, puerto. ADR-0264 D4 dice que el establecimiento es un lugar de una Party. Ninguno define **el sitio físico** como dato propio, así que cada entidad guarda su posición a su manera. En MDM hay cinco formas, y las coordenadas faltan donde hay dirección.

**El segundo hueco.** El territorio tiene un solo padre (ADR-0266 D3). Una zona de reparto o de cobertura no es territorio: cruza distritos y cambia cuando el negocio quiere. Hoy no tiene dónde vivir.

## 2. Factores de Decisión

- Un sitio usado por varias entidades se registra una vez.
- El territorio es de la suite; el sitio, de cada tenant.
- Cada entidad usa la precisión que conoce: país, distrito, dirección o punto.
- MDM no se convierte en un GIS.
- La base de datos puede comprobar las referencias.

## 3. Opciones Consideradas

| Opción | Ventajas | Desventajas |
|---|---|---|
| A. Cada entidad guarda su dirección y su punto | Nada que cambiar | Duplica; nadie sabe que dos registros son el mismo sitio |
| B. El sitio es un `GeoPlace` más | Un solo árbol y un solo buscador | Mezcla datos de un tenant con el catálogo común; un almacén privado sería visible para todos |
| **C. `Location` como maestro del tenant, que referencia a Geografía** | Separa los dueños; reutilizable; Geografía no cambia | Una entidad y una pantalla más |
| D. Un GIS como dueño de las ubicaciones | Geometría completa | Otro sistema para un dato que casi siempre es una dirección y un punto |

## 4. Decisión

**Opción C.**

**D1 — `Location` es un maestro del tenant en MDM.** Representa un sitio físico concreto. Vive en el contexto `Locations`, separado de `Geography` y del de partes, y se aísla por tenant (ADR-0010). `Geography` no lo conoce.

**D2 — Qué contiene.** Identidad estable, código único en el tenant, nombre, tipo de catálogo, país, vigencia y estado. Además, **al menos uno** de estos tres datos:

- `geoPlaceId`: el territorio, en el nivel más fino conocido;
- `PostalAddress`: líneas, código postal y referencia;
- `GeoPoint`: latitud, longitud, precisión, fuente y fecha, siempre en WGS 84. La elevación es opcional.

El país del lugar y el de la ubicación coinciden. Quien solo conoce el territorio referencia un `GeoPlace` y no crea una ubicación.

**D3 — La ubicación no sabe quién la usa.** Cada entidad guarda `locationId`, y el propósito (fiscal, entrega, facturación) es de ese uso. No existe una tabla genérica con «tipo de entidad» e «id de entidad»: la base de datos no la puede comprobar.

**D4 — El establecimiento sigue siendo de la Party.** ADR-0264 D4 no cambia: el establecimiento dice qué papel tiene ese sitio para esa Party y lleva su código tributario. Pasa a referenciar una `Location` en vez de copiar la dirección. Dos establecimientos pueden compartir una.

El cambio es por fases. **Hoy** un establecimiento lleva una ubicación o su propia dirección, nunca las dos; el que ya usa una ubicación puede cambiarla, pero no volver a una dirección propia. **Después**, cuando los datos y los sistemas que escriben lo permitan, la ubicación será obligatoria ([G-750](../../../GAPS.md)).

**D5 — Recinto propio y terminal pública.** El recinto que pertenece a un tenant es una `Location` que apunta al puerto que la contiene. La terminal que usan varios tenants sigue en Geografía como lugar de comercio exterior.

**D6 — Identificadores.** `LocationIdentifier { scheme, value, externalSystemId, validFrom, validTo }`: GLN, código del ERP, código interno. El par `(esquema, valor)` vigente, junto con el sistema de origen si lo hay, es único en el tenant. Ninguno es la identidad.

**D7 — Mudarse no es corregir.** Corregir edita la ubicación y sube su versión. Mudarse crea otra, y cada uso cambia su referencia con su fecha. Una ubicación inactiva no admite usos nuevos y sigue resolviendo los antiguos. Los documentos emitidos guardan su propia copia de la dirección.

**D8 — `GeographicArea` se define por miembros.** Es una zona de negocio del tenant, con tipo y vigencia. Cada miembro es un lugar **o** una ubicación, e **incluye** o **excluye**. Incluir un lugar incluye lo que contiene. Si dos miembros se contradicen, gana el más específico: la ubicación sobre el lugar, y el lugar hijo sobre su padre. Un área no contiene otras áreas, y dos áreas pueden solaparse.

**D9 — Sin geometría en MDM.** Los polígonos, las rutas, las distancias y el cálculo de «qué zona contiene este punto» son de un GIS o del TMS. Un área puede guardar la referencia externa a su polígono.

**D10 — La geocodificación propone y una persona confirma.** Va detrás de un puerto (ADR-0266 D8). Solo se admite un proveedor cuya licencia permita **conservar** el resultado sin plazo; el punto guarda su fuente y su licencia.

**D11 — Eventos.** MDM emite `LocationEvent` y `GeographicAreaEvent` con el estado completo y su secuencia. El consumidor mantiene su copia y no edita. Construido para la ubicación en el topic compactado `mdm.location.state`; el contrato es [asyncapi-ubicaciones-mdm-008](../../../docs/02-diseno/asyncapi-ubicaciones-mdm-008.yaml).

## 5. Consecuencias

### Positivas

- Un sitio se corrige una vez y llega a toda la suite.
- El TMS y los demás sistemas reciben dirección, punto y código en un solo dato.
- Una zona se cambia sin tocar el territorio ni pedir un GIS.

### Desventajas / Compensaciones

- El sitio se registra en su propia pantalla, «Sitios», y el establecimiento lo elige. Mientras se escribe una dirección propia, la pantalla avisa si ya hay un sitio en ella.
- La dirección de un establecimiento puede cambiar sin que cambie la versión de su socio. Quien sincroniza socios por fecha no se entera ([G-752](../../../GAPS.md)).
- Corregir una ubicación afecta a todos sus usos: hay que mostrar cuáles son antes de guardar.
- Aparecen ubicaciones duplicadas si nadie las revisa. MDM avisa de las candidatas y no las fusiona solo.
- Una zona que corta un distrito por la mitad no se puede expresar por miembros. Necesita el GIS.

### Cuándo NO

Con una sola entidad que tenga dirección y sin coordenadas ni zonas, la opción A basta.

### Preguntas abiertas al aceptar

Se aceptó con ellas abiertas; están en [G-754](../../../GAPS.md).

- El modelo de dominio DOM-MDM-002 todavía no recoge la ubicación.
- El TMS y SIL no han confirmado que aceptan `locationId` como referencia.
- Falta decidir si el punto del domicilio de una persona es dato personal, como pide ADR-0264 D9. Hoy `mdm-api` solo admite organizaciones.

## 6. Cumplimiento y Trazabilidad

| Ítem | Notas |
|---|---|
| Decisión local | [D-075](../../../DECISIONS.md#decisiones-locales) y [D-076](../../../DECISIONS.md#decisiones-locales) |
| Análisis | [AA-MDM-002](../../../docs/02-diseno/analisis-geografia-ubicaciones-mdm-002.es.md) |
| Contrato | [API-MDM-007](../../../docs/02-diseno/openapi-ubicaciones-mdm-007.yaml) y [API-MDM-002](../../../docs/02-diseno/openapi-party-mdm-002.yaml) 0.35.0 |
| Código | `src/apps/mdm-api/Mdm.Domain/Locations/`; `src/libs/mdm-app/src/presentation/features/locations/` |
| ADR relacionados | ADR-0266, ADR-0264, ADR-0010, ADR-0098, ADR-0031 |
| Detalle local | [ADR-MDM-002](./MDM-002-modelo-geografico-de-la-suite.es.md), D7, D9, D12 y D13 |

## 7. Historial de Cambios

| Versión | Fecha | Autor | Cambios |
| :--- | :--- | :--- | :--- |
| 1.2.0 | 2026-12-26 | aarroyo, con Claude Code | Construida la geocodificación (D10), con su ADR de proveedor. No cambia ninguna decisión |
| 1.1.0 | 2026-12-25 | aarroyo, con Claude Code | Construido el evento de la ubicación (D11). No cambia ninguna decisión |
| 1.0.0 | 2026-12-25 | aarroyo, con Claude Code | Aceptado en este repositorio y construidos D1 a D7. D4 detalla el cambio por fases |
| 0.1.0 | 2026-12-25 | aarroyo, con Claude Code | Borrador inicial |

---

<p align="center">
  <strong>© Organización S.A.</strong> · RUC 20100412447 · Operador Logístico Aduanero desde 1978
</p>
