# Análisis de arquitectura — Geografía y gestión de ubicaciones en MDM

> **Código:** `AA-MDM-002`
> **Fase:** 2 — Diseño
> **Estado:** Borrador, versión 0.8.0. El propietario aprobó las siete decisiones de §8 el 2026-12-25 ([D-075](../../DECISIONS.md#decisiones-locales)). Construidas las etapas 1 a 5 y la 7; la 6 espera un consumidor real.
> **Parte de:** [ADR-MDM-002](../../reference/architecture/adrs/MDM-002-modelo-geografico-de-la-suite.es.md) (`Borrador`), ADR-0266 de `organizacion_arch` (`Aceptado`), [MD-MDM-003](./modelo-datos-geografia-mdm-003.es.md) y [AA-MDM-001](./analisis-business-partner-mdm-001.es.md)
> **Hub del área:** [MDM — Datos Maestros](./hub-mdm.es.md)

## Respuesta corta

**La opción «Geografía» no basta. Debe pasar a ser una parte de un módulo mayor, «Ubicaciones» (Geographic Location Management).**

1. **El catálogo está bien diseñado.** Ya es internacional: niveles por país como dato, códigos con autoridad y vigencia, UN/LOCODE. El ubigeo es un esquema de código más, no la estructura.
2. **Estaba casi sin construir.** Al hacer el análisis, el servidor guardaba solo nueve países. Desde la etapa 1 (2026-12-25) sirve también divisiones, niveles, nombres y códigos de Perú y Chile, en lectura. Desde la etapa 4 sirve también los puertos, que llegan por importación. Las localidades siguen solo en el simulador de la web.
3. **Falta un concepto.** Geografía responde «¿qué distrito es?», pero nadie responde «¿dónde está exactamente este almacén?». Ese dato se repite hoy con formas distintas en establecimientos, sedes, puntos de abastecimiento y recintos.
4. **La dirección construida era peruana.** `Party` la guardaba con las columnas `Ubigeo`, `Department`, `Province` y `District`. Desde la etapa 2 (2026-12-25) guarda el lugar de Geografía y se escribe con el formato de su país. No había direcciones que migrar.

| Nombre | Qué significa | Dónde se usa |
| :--- | :--- | :--- |
| **Ubicaciones** · `Geographic Location Management` | El módulo completo | Grupo del menú; ya existe con ese nombre |
| **Geografía** · `Geography` | Catálogo de referencia: países, divisiones, localidades y sus códigos. Igual para todos los tenants | Opción dentro de Ubicaciones |
| **Ubicación** · `Location` | Un sitio concreto que un tenant usa: un almacén, una planta, una oficina | Opción nueva dentro de Ubicaciones |
| **Área geográfica** · `GeographicArea` | Una zona que define el negocio: cobertura, reparto, comercial | Opción nueva, etapa posterior |

## 1. Diagnóstico de la implementación actual

### 1.1 Qué existe de verdad

| Capacidad | Servidor (`mdm-api`) | Web con simulador | Diseño |
| :--- | :--- | :--- | :--- |
| Países ISO 3166-1 | **Construido:** 9 países, solo lectura | Alta, edición y estado | Completo |
| Niveles por país | No | Hasta 6 niveles por país; solo Perú los tiene declarados | Completo |
| Divisiones administrativas | No | Perú completo: 25 departamentos, 196 provincias y 1874 distritos | Completo |
| Localidades | No | El tipo existe; una de ejemplo | Completo |
| Códigos con autoridad y vigencia | No; solo las tres columnas ISO del país | Añadir y vencer | Completo |
| Nombres por idioma y clase | Dos columnas en el país: oficial e inglés | Se leen; no se añaden ni se vencen | Completo |
| Puertos y lugares UN/LOCODE | No | Sí, con datos de demostración | Completo |
| Sucesiones territoriales | No | Solo lectura | Completo |
| Zonas postales | No | Solo el patrón del código postal del país | Completo |
| Coordenadas | No | Un punto por lugar, con precisión y fuente; ninguno cargado | Parcial |
| Importación con revisión | No | Simulada | Completo |
| Dirección | **Construida** dentro de `Party`; neutral desde la etapa 2 | Enlazada al lugar | Los nombres anteriores aún se publican ([G-615](../../GAPS-backlog.md)) |
| Ubicación como entidad | No | No | **No** |
| Áreas operativas | No | No | **No** |
| Geocodificación | No | No | Al hacer el análisis, puerto `IGeocoder` previsto y sin proveedor. Desde la etapa 5, en el servidor y en la web ([ADR-MDM-004](../../reference/architecture/adrs/MDM-004-geocodificacion-con-amazon-location.es.md)) |

En base de datos, el esquema `mdm_geo` tiene **una tabla**, `Countries`. El modelo de datos describe unas veinte.

### 1.2 Problemas

| # | Problema | Consecuencia | Evidencia |
| :--- | :--- | :--- | :--- |
| P1 | **Resuelto (etapas 1 y 2).** El servidor no guardaba lugares y rechazaba `geoPlaceId` con 422 | Ninguna dirección real se puede enlazar a un distrito | [G-741](../../GAPS.md) |
| P2 | **Resuelto (etapa 2).** La dirección de `Party` tenía columnas peruanas | Un estado de Brasil o una comuna de Chile no tienen dónde ir | `Mdm.Domain/Parties/PartyParts.cs` |
| P3 | No existe `Location`; la posición se representa de cinco formas | El mismo almacén se escribe varias veces y no hay forma de saber que es el mismo | §1.3; resuelto en la etapa 3 |
| P4 | Un puerto oficial y un almacén propio son el mismo tipo, `TradeLocation` | Se mezcla un dato de la suite con un sitio que pertenece a un tenant | `mdm-contracts/src/geography.ts` |
| P5 | Un lugar tiene un solo padre y no hay agrupaciones alternativas | No se puede expresar «zona norte de reparto» ni una región comercial | Diseño vigente |
| P6 | El contrato OpenAPI estaba duplicado y las copias diferían | **Corregido el 2026-12-25.** Había 63 operaciones en una (0.15.0) y 61 en otra (0.1.0). La primera afirmaba que comercio exterior e importaciones estaban construidos, y en `mdm-api` no lo están | [G-745](../../GAPS.md) |
| P7 | Solo Perú tiene niveles y divisiones | La promesa multipaís no se ha probado con una segunda estructura | `mdm-mock/src/geo-seed.ts` |

### 1.3 La misma idea, cinco formas

| Dónde | Dirección | Lugar | Coordenadas |
| :--- | :---: | :---: | :---: |
| Establecimiento del socio de negocio | Sí | Sí | No |
| Ubicación propia del socio (`PartyLocation`) | No | Sí | No |
| Sede de la empresa (`Branch`) | Sí | Sí | No |
| Punto de abastecimiento (`FillingSite`) | No | No | Sí, y radio de geocerca |
| Recinto propio (`TradeLocation`) | No | Es el lugar mismo | Sí |

Las coordenadas están donde no hay dirección, y la dirección donde no hay coordenadas.

### 1.4 Qué conviene conservar

- Identidad propia del lugar, independiente de su código. Si el código cambia, las referencias no se rompen.
- Niveles por país como dato (ADR-0266 D2).
- Códigos con esquema, autoridad, vigencia, fuente y licencia (D4 y D7).
- Cambios territoriales con revisión humana: ninguna dirección se reasigna sola (D5).
- Configuración regional separada de la geografía ([D-070](../../DECISIONS.md#decisiones-locales)).

## 2. Comparación con soluciones y estándares internacionales

### 2.1 Soluciones empresariales

| Aspecto | SAP S/4HANA | Oracle | Dynamics 365 F&O | MDM hoy |
| :--- | :--- | :--- | :--- | :--- |
| Dirección | Tabla central de direcciones (`ADRC`), compartida | Ubicación compartida por las Parties | `LogisticsPostalAddress`, compartida entre empresas | Copiada dentro de cada entidad |
| Ubicación separada de la dirección | En transporte, como maestro propio | Sí | Sí: `LogisticsLocation` se enlaza a la Party y a la dirección | No |
| Divisiones | País y región; ciudades, calles y códigos postales en la estructura regional | Estructura y jerarquía por país, y validación por país | País, estado, condado, ciudad y distrito | Hasta 6 niveles por país |
| Nombres y códigos alternativos | No verificado | Sí, con fechas | No verificado | Sí, con vigencia (diseño) |
| Vigencia de la dirección | No verificado | No verificado | Sí, desde y hasta | No |
| Zonas de negocio | Zona de transporte | Zonas definidas por el usuario sobre la jerarquía maestra | No verificado | No |
| Coordenadas | Geocodificador opcional | En la ubicación, en transporte | No verificado | Solo en el lugar |

**Lo que repiten los tres:** la dirección es un registro propio y compartido, y cada negocio la referencia con un propósito. **Donde MDM está mejor:** los niveles son dato, sin columnas fijas de estado o condado, y cada código lleva autoridad y licencia.

### 2.2 Estándares

| Estándar | Qué regula | Qué adoptar |
| :--- | :--- | :--- |
| ISO 3166-1 y 3166-2 | Códigos de países y subdivisiones | Ya adoptado. Usar 3166-2 como código adicional, no como estructura |
| ISO 19112 | Ubicar por identificador y modelo de nomenclátor | El catálogo **es** un nomenclátor: tipo de lugar, lugar e identificador |
| ISO 19160-1 | Modelo conceptual de direcciones | Separar la dirección, sus componentes y el objeto al que apunta |
| ISO 19160-4 y UPU S42 | Componentes postales y formato por país | Formato de dirección por país como dato |
| ISO 19115 | Metadatos: linaje, extensión, sistema de referencia | Solo fuente, versión, fecha y licencia. El resto es de un catálogo GIS |
| WGS 84 (EPSG:4326) | Sistema de coordenadas | El único que guarda MDM; otro se convierte al entrar |
| UN/LOCODE | Puertos y lugares de comercio | Ya adoptado. Trae la función del lugar y, a veces, su punto |

### 2.3 Geocodificación

Es un servicio, no un dato maestro. **La licencia decide el proveedor antes que la calidad:** Google Maps Platform limita a 30 días la conservación de coordenadas obtenidas con su API, y solo permite guardar sin plazo su identificador de lugar. Un maestro no puede apoyarse en un dato que debe borrar. El ADR del proveedor debe exigir **derecho a conservar el resultado**. Así se eligió Amazon Location ([ADR-MDM-004](../../reference/architecture/adrs/MDM-004-geocodificacion-con-amazon-location.es.md)).

## 3. Funcionalidades faltantes y oportunidades

### 3.1 Qué le toca a MDM

| # | Concepto | Clasificación | Motivo |
| :--- | :--- | :--- | :--- |
| 1 | Países | **Núcleo** | Todos los sistemas los usan |
| 2 | Divisiones administrativas | **Núcleo** | Las exigen comprobantes, impuestos y aduanas |
| 3 | Jerarquías configurables | **Núcleo** | Es lo que evita suponer que todo país es Perú |
| 4 | Localidades | **Núcleo, por demanda** | Se registran las que se usan; no se importa el mundo entero |
| 5 | Ubicaciones con coordenadas | **Núcleo** (punto) | Punto, precisión y fuente. La elevación, opcional |
| 6 | Direcciones | **Núcleo** | Es el dato más repetido y con más errores |
| 7 | Códigos geográficos | **Núcleo** | Permiten interoperar con ERP, aduanas y navieras |
| 8 | Geocodificación | **Integración externa** | MDM guarda el resultado, no calcula |
| 9 | Áreas geográficas | **Complementario** | MDM guarda qué lugares las componen; los polígonos van en un GIS |
| 10 | Vigencia y mantenimiento | **Núcleo** | Sin historia, un documento antiguo cambia de dirección |

**Fuera de MDM:** rutas, distancias, tráfico, seguimiento en vivo, mapas, análisis espacial, cálculo de «qué polígono contiene este punto» y conversión entre sistemas de coordenadas.

### 3.2 Lo que falta, por importancia

1. Lugares, niveles y códigos **en el servidor**.
2. Dirección sin forma peruana y con formato por país.
3. `Location` como entidad compartida, con identificadores propios y externos.
4. Coordenadas en la ubicación, no solo en el distrito.
5. Un segundo país con otra estructura, como prueba del modelo.
6. Zonas de negocio.
7. Edición de nombres, sucesiones y zonas postales, que hoy están solo en papel.

### 3.3 Oportunidades

- **Detectar duplicados:** dos ubicaciones con el mismo lugar y la misma dirección, o a pocos metros, son candidatas a ser la misma.
- **Calidad visible:** qué porcentaje de ubicaciones tiene lugar, coordenadas y fuente.
- **Una sola carga para la suite:** TMS, SIL y Depósito Temporal dejan de mantener sus propias listas (ADR-0266 D1).

## 4. Modelo conceptual objetivo

### 4.1 Cuatro preguntas, cuatro conceptos

| Pregunta | Concepto | Ejemplo | Dueño del dato |
| :--- | :--- | :--- | :--- |
| ¿A qué territorio pertenece? | `GeoPlace` | Distrito de Ventanilla | La suite |
| ¿Cómo se escribe para llegar o facturar? | `PostalAddress` | Av. Néstor Gambetta km 14 | El tenant |
| ¿Dónde está en el mapa? | `GeoPoint` | Latitud, longitud, precisión y fuente | El tenant |
| ¿Qué sitio es? | `Location` | Almacén Callao 2 | El tenant |

`Location` une las otras tres y **ninguna es obligatoria por sí sola**. Un pozo sin dirección tiene punto; una oficina sin coordenadas tiene dirección. Se exige el país y al menos uno de los tres datos.

**Cada entidad elige su precisión.** Si solo se conoce el territorio («el cliente es de Arequipa»), referencia un `GeoPlace`. Si es un sitio concreto, referencia una `Location`. No se crea una ubicación para decir solo el país.

```mermaid
flowchart TB
    subgraph SUITE["Dato de la suite, igual para todos los tenants"]
        GEO["Geography<br/>países, divisiones, localidades, puertos y códigos"]
    end
    subgraph TENANT["Dato de cada tenant"]
        LOC["Location<br/>dirección, punto e identificadores"]
        AREA["GeographicArea<br/>zonas de negocio"]
    end
    subgraph USO["Quién la usa, por su identificador"]
        EST["Establecimiento del socio"]
        BRA["Sede de la empresa"]
        FIL["Punto de abastecimiento"]
        EXT["TMS, SIL, ERP"]
    end
    GCD["Geocodificador externo"]
    GIS["GIS externo<br/>polígonos y análisis"]
    LOC -->|"está en"| GEO
    AREA -->|"agrupa"| GEO
    AREA -->|"agrupa"| LOC
    EST --> LOC
    BRA --> LOC
    FIL --> LOC
    EXT --> LOC
    GCD -.->|"propone el punto"| LOC
    AREA -.->|"referencia al polígono"| GIS
```

### 4.2 Reglas

1. **Geografía no depende de nadie.** No conoce ubicaciones, socios ni tenants.
2. **La ubicación no sabe quién la usa.** El establecimiento guarda `locationId`; no hay una tabla genérica con «tipo de entidad» e «id de entidad», que la base de datos no puede validar.
3. **El propósito es del uso, no del sitio.** «Fiscal» o «entrega» sigue en el establecimiento ([D-074](../../DECISIONS.md#decisiones-locales)).
4. **Los documentos copian la dirección.** Una factura emitida conserva el texto que tenía, aunque la ubicación cambie.
5. **Mudarse no es corregir.** Corregir una errata edita la ubicación; mudarse crea otra, y el establecimiento cambia de referencia con su fecha.
6. **El código no es la identidad.** Ubigeo, UN/LOCODE, GLN o el código del ERP son identificadores, y puede haber varios.
7. **Las agrupaciones alternativas son áreas.** El territorio mantiene un solo padre.
8. **Región del tenant no es geografía.** Moneda, idioma y formato siguen aparte ([D-070](../../DECISIONS.md#decisiones-locales)).

### 4.3 Integración

| Con quién | Qué intercambia | Cómo |
| :--- | :--- | :--- |
| ERP | Dirección y código externo | `LocationIdentifier` con el sistema de origen; traducción en el adaptador |
| TMS, SIL, Depósito Temporal | Ubicaciones y lugares | API de consulta y eventos `LocationEvent` y `GeoPlaceEvent` por Kafka. Requiere el outbox ([G-312](../../GAPS-backlog.md)) |
| GIS | Polígono de un área | MDM guarda la referencia, no la geometría |
| Geocodificador | Punto propuesto | Puerto `IGeocoder`; una persona acepta el resultado dudoso |
| Fuentes oficiales | INEI, UNECE, ISO | Importación con revisión de diferencias y licencia |

## 5. Propuesta de entidades y relaciones

```mermaid
erDiagram
    Country ||--o{ CountryTerritorialLevel : "declara"
    Country ||--o| AddressFormat : "usa"
    Country ||--|| GeoPlace : "es"
    GeoPlace |o--o{ GeoPlace : "contiene"
    GeoPlace ||--o{ GeoPlaceName : "se llama"
    GeoPlace ||--o{ GeoPlaceCode : "se identifica"
    CodeScheme ||--o{ GeoPlaceCode : "define"
    GeoPlace ||--o| TradeLocation : "si es puerto"
    GeoPlace |o--o{ Location : "ubica"
    LocationType ||--o{ Location : "clasifica"
    Location ||--o| PostalAddress : "tiene"
    Location ||--o| GeoPoint : "tiene"
    Location ||--o{ LocationIdentifier : "se identifica"
    GeographicArea ||--o{ GeographicAreaMember : "se compone"
    GeoPlace |o--o{ GeographicAreaMember : "pertenece"
    Location |o--o{ GeographicAreaMember : "pertenece"
    Location |o--o{ Establishment : "es usada"
```

### 5.1 Contexto `Geography` (dato de la suite, sin `TenantId`)

| Entidad | Atributos principales | Estado |
| :--- | :--- | :--- |
| `Country` | `alpha2`, `alpha3`, `numericCode`, nombres, estado | Construida |
| `CountryTerritorialLevel` | `countryCode`, `order`, `canonicalLabel` (ADM1…), `localLabel`, `isAddressLevel` | Diseñada |
| `GeoPlace` | `id`, `type` (`Country`, `AdministrativeDivision`, `Locality`, `TradeLocation`), `parentId`, `level`, vigencia, estado | Diseñada |
| `GeoPlaceName` | `language`, `kind`, `value`, vigencia | Diseñada |
| `GeoPlaceCode` | `scheme`, `value`, `authority`, vigencia, fuente, licencia. En MD-MDM-003 se llama `OfficialCodes` | Diseñada |
| `CodeScheme`, `CodeCorrespondence` | Esquemas y equivalencias entre códigos | Diseñadas |
| `GeoPlaceSuccession` | Fusión, división, cambio de nombre o de código. En MD-MDM-003, `Successions` | Diseñada |
| `PostalZone` | `countryCode`, `postalCode`, lugares que cubre | Diseñada |
| `TradeLocation` | `unLocode`, funciones, estado UNECE | Diseñada |
| `AddressFormat` | `countryCode`, orden de líneas, campos obligatorios, etiquetas | **Nueva** |

### 5.2 Contexto `Locations` (dato del tenant, con `TenantId`)

| Entidad | Atributos principales |
| :--- | :--- |
| `Location` | `id`, `tenantId`, `code`, `name`, `locationTypeCode`, `countryCode`, `geoPlaceId` (opcional), `parentLocationId` (opcional), vigencia, estado, `version` |
| `LocationType` | Catálogo: `OFFICE`, `WAREHOUSE`, `PLANT`, `CONTAINER_YARD`, `FUEL_STATION`, `SITE` |
| `PostalAddress` (valor) | `lines`, `postalCode`, `reference`, `localityText`, `administrativeAreaText`. Los dos textos solo valen en países sin niveles cargados |
| `GeoPoint` (valor) | `latitude`, `longitude`, `elevationMeters` (opcional), `precision`, `source`, `capturedAt`. Siempre WGS 84 |
| `LocationIdentifier` | `scheme` (`GLN`, `ERP`, `INTERNAL`…), `value`, `externalSystemId`, vigencia |
| `GeographicArea` | `id`, `tenantId`, `code`, `name`, `areaType` (`SERVICE`, `DELIVERY`, `COMMERCIAL`, `OPERATIONAL`), vigencia, `externalBoundaryRef` (opcional) |
| `GeographicAreaMember` | `areaId`, `geoPlaceId` **o** `locationId`, `mode` (`INCLUDE`, `EXCLUDE`) |

### 5.3 Quién referencia una ubicación

| Entidad de MDM | Hoy | Objetivo |
| :--- | :--- | :--- |
| `Establishment` | Dirección copiada en columnas | `locationId` y su propósito |
| `PartyLocation` | País y camino del lugar | País y `geoPlaceId`: es territorio, no un sitio. El camino se calcula al leer |
| `Branch` | Dirección copiada | `locationId`, al retirar `Tenant` y `Branch` ([G-552](../../GAPS-backlog.md)) |
| `FillingSite` | Latitud, longitud y radio propios | `locationId`; el radio sigue siendo suyo |
| Recintos propios en `TradeLocation` | Lugar de la suite | `Location` del tenant con `geoPlaceId` al puerto |
| Institución portuaria | Puerto por `placeId` | Sin cambio: apunta a un lugar oficial |

La **terminal pública** que usan varios tenants sigue en Geografía. Solo pasa a `Location` el recinto que pertenece a un tenant.

## 6. Matriz de funcionalidades

**Actual:** ● en servidor · ◐ solo web con simulador o diseño · ○ no existe.

| Funcionalidad | Actual | Qué falta | Recomendación | Prioridad |
| :--- | :---: | :--- | :--- | :---: |
| Consultar países | ● | Códigos y niveles en la ficha | Completar | Alta |
| Cargar más países | ◐ | Escritura y carga ISO | Cargar los que se usan | Media |
| Niveles por país | ◐ | Servidor | Construir | **Alta** |
| Divisiones administrativas | ◐ | Servidor y carga del INEI | Construir | **Alta** |
| Localidades | ◐ | Servidor | Alta manual por demanda | Media |
| Varios códigos por lugar | ◐ | Servidor | Construir | **Alta** |
| Nombres por idioma | ◐ | Servidor y edición | Construir la lectura; la edición, después | Media |
| Dirección neutral por país | ● | Formato de más países, cuando se usen | Construida en la etapa 2 | **Alta** |
| Dirección enlazada al lugar | ● | Retirar los nombres anteriores de la API | Construida en la etapa 2 | **Alta** |
| Ubicación compartida | ● | Hacerla obligatoria en el establecimiento ([G-750](../../GAPS.md)) | Construida en la etapa 3; en el lugar de llenado, también en el servidor ([D-118](../../DECISIONS.md#decisiones-locales)) | **Alta** |
| Coordenadas de la ubicación | ● | Confirmarlas en un mapa | Captura manual construida en la etapa 3 | Alta |
| Identificadores externos | ● | Agregar los de un ERP desde la pantalla ([G-751](../../GAPS.md)) | Construidos en la etapa 3 | Alta |
| Puertos UN/LOCODE | ● | Cargar el archivo de UNECE ([G-757](../../GAPS.md)). El alta y la corrección a mano están desde el 2026-12-31 ([D-117](../../DECISIONS.md#decisiones-locales)) | Construidos en la etapa 4 | Alta |
| Importar con revisión | ● | Lectores de otras fuentes, cuando se usen | Construida en la etapa 4 para UN/LOCODE | Media |
| Eventos a la suite | ● | Los de socios ([G-312](../../GAPS-backlog.md)) | Construidos en la etapa 4 para lugares y ubicaciones | Alta |
| Zonas de negocio | ○ | `GeographicArea` por miembros | Construir cuando un sistema la pida | Media |
| Sucesiones territoriales | ✅ | Hecho ([D-079](../../DECISIONS.md#decisiones-locales)) | Antes del primer cambio oficial que afecte datos | Media |
| Zonas postales | ✅ | Hecho ([D-079](../../DECISIONS.md#decisiones-locales)) | Solo en países que las usen para validar | Baja |
| Geocodificar | ◐ | La clave del proveedor y medir el acierto ([G-764](../../GAPS.md)) | Integrada; apagada sin clave | Media |
| Mostrar mapa | ○ | Proveedor ([G-634](../../GAPS-backlog.md)) | Integrar, solo para confirmar el punto | Baja |
| Dibujar y consultar polígonos | ○ | — | **No incorporar**; GIS externo | — |
| Rutas, distancias y seguimiento | ○ | — | **No incorporar**; TMS o servicio externo | — |

## 7. Roadmap priorizado por impacto y complejidad

| Etapa | Qué entrega | Impacto | Complejidad | Depende de | Está terminada cuando |
| :---: | :--- | :---: | :---: | :--- | :--- |
| **0** | Decisiones de §8 (**aprobadas**), ADR de `Location` y áreas, enmienda de ADR-MDM-002 y un solo OpenAPI | Alto | Baja | Propietario | Hay un contrato y describe lo que existe |
| **1** ✅ | Lugares, niveles, nombres y códigos en `mdm-api`, en lectura (**hecha el 2026-12-25**) | Muy alto | Alta | 0 | Perú y **un segundo país con otra estructura** se consultan con el mismo código |
| **2** ✅ | Dirección neutral, enlazada al lugar, y formato por país (**hecha el 2026-12-25**) | Muy alto | Media | 1 | `Party` no tiene columnas peruanas y acepta `geoPlaceId` |
| **3** ✅ | `Location` con punto e identificadores; establecimiento y abastecimiento la referencian (**hecha el 2026-12-25**; el abastecimiento, solo en el simulador, porque `mdm-api` no lo tiene) | Muy alto | Alta | 2 | Un almacén usado por dos entidades se registra una vez |
| **4** ✅ | Puertos UN/LOCODE, importación con revisión y eventos (**hecha el 2026-12-25**; el archivo de UNECE aún no se ha cargado) | Alto | Alta | 1 y outbox | Otro sistema mantiene su copia solo con eventos |
| **5** ✅ | Geocodificación por `IGeocoder` (**hecha el 2026-12-26**, con Amazon Location; sin consultas reales hasta tener la clave) | Medio | Media | 3 y ADR del proveedor | El punto propuesto guarda fuente y licencia que permite conservarlo |
| **6** | `GeographicArea` por miembros (**en espera**: ningún sistema de la suite la pide todavía) | Medio | Media | 3 y un consumidor real | Una zona de reparto se define sin polígonos |
| **7** ✅ | Sucesiones, zonas postales y edición de nombres (**hecha el 2026-12-26**; registrar un lugar nuevo, el 2026-12-31, [D-117](../../DECISIONS.md#decisiones-locales)) | Medio | Alta | 1 y 2 | Una fusión de distritos lista las direcciones afectadas y no cambia ninguna |

**Por dónde empezar:** etapas 1 y 2 seguidas. La tabla de establecimientos está vacía, así que quitar las columnas peruanas hoy no toca datos. Tras la primera importación desde un ERP sería una migración.

**Riesgo principal:** construir `Location` como un cajón genérico. Se controla con las reglas 2 y 3 de §4.2: no sabe quién la usa ni para qué.

## 8. Decisiones aprobadas

El propietario aprobó las siete, tal como se recomendaban, el 2026-12-25 ([D-075](../../DECISIONS.md#decisiones-locales)).

| # | Decisión | Recomendación |
| :--- | :--- | :--- |
| DG-1 | Nombre del módulo | «Ubicaciones», con «Geografía» como su catálogo |
| DG-2 | Crear `Location` como maestro del tenant | Sí |
| DG-3 | Dirección sin columnas peruanas, con formato por país | Sí, antes de cargar datos |
| DG-4 | Recintos propios como `Location`; terminales públicas en Geografía | Sí |
| DG-5 | Áreas por miembros, sin polígonos en MDM | Sí |
| DG-6 | Geocodificación externa, con derecho a conservar el resultado como requisito | Sí |
| DG-7 | Segundo país para probar el modelo | Chile: usa región, provincia y comuna, y ya está en el catálogo |

DG-2, DG-4 y DG-5 amplían ADR-0266, que no define `Location` ni áreas. Las recoge [ADR-MDM-003](../../reference/architecture/adrs/MDM-003-la-ubicacion-es-un-maestro-del-tenant.es.md), `Aceptado` en este repositorio ([D-076](../../DECISIONS.md#decisiones-locales)).

## 9. Qué no resuelve este análisis

- Qué direcciones y códigos trae cada ERP ([G-545](../../GAPS-backlog.md)).
- Si UN/LOCODE e ISO 3166-2 se pueden redistribuir ([G-616](../../GAPS-backlog.md)). Hasta entonces, uso interno.
- Si las coordenadas del domicilio de una persona son dato personal y qué control exigen ([G-534](../../GAPS-backlog.md)). Hay que decidirlo antes de geocodificar personas.
- Cuántas ubicaciones tendrá cada tenant: no hay medición.

## 10. Fuentes y confianza

Consultadas el 2026-12-25. El diagnóstico de §1 sale del código, las migraciones, la base de datos local y los documentos de este repositorio.

| Afirmación | Fuente | Confianza |
| :--- | :--- | :--- |
| SAP: la estructura regional contiene códigos postales, ciudades y calles | [SAP Library, Regional Structure](https://help.sap.com/saphelp_470/helpdata/en/e0/597b52e88b11d4b35d0050dadef62b/content.htm) | Leída; es de una versión antigua |
| SAP: `ADRC` es la tabla central y valida la región con el país | [ADRC](https://leanx.eu/en/sap/table/adrc.html) y ayuda de SAP | Extracto del buscador |
| SAP: geocodificación opcional en direcciones del BP | [SAP Community](https://community.sap.com/t5/enterprise-resource-planning-blog-posts-by-sap/enabling-sap-data-quality-management-microservices-for-location-data-on-s/ba-p/13561442) | Extracto del buscador |
| Oracle: jerarquía por país, nombres y códigos alternativos, fechas y zonas de usuario | [Guía de jerarquía geográfica de TCA 12.1](https://docs.oracle.com/cd/E18727_01/doc.121/e13568/T331417T427156.htm) | Leída; es de E-Business Suite |
| Oracle: estructura, jerarquía y validación en Fusion | [Geography Structures, Hierarchies, and Validation](https://docs.oracle.com/en/cloud/saas/sales/oacdm/manage-geography-structures-hierarchies-and-validation.html) | Extracto del buscador |
| Oracle: coordenadas en la ubicación de transporte; región definida por el usuario | [Geo-coding en OTM](https://docs.oracle.com/en/cloud/saas/transportation/26a/otmca/geo-coding-and-external-distance-time.html) | Extracto del buscador |
| Dynamics 365: ubicación separada, enlazada a la Party, con propósito y vigencia | [Marco de direcciones](https://daxtechies.blogspot.com/2016/02/understanding-address-framework.html) | Leída; es un blog de 2016, no documentación de Microsoft |
| ISO 19112: modelo de referencia por identificadores y esquema de nomenclátor | [ISO/TC 211](https://committee.iso.org/sites/tc211/home/projects/projects---complete-list/iso-19112.html) | Leída la ficha, no la norma |
| ISO 19160-1 y 19160-4 | [ISO 19160-1](https://www.iso.org/standard/61710.html) · [ISO/TC 211, direcciones](https://committee.iso.org/sites/tc211/home/standards-in-action/addressing.html) | Extracto del buscador |
| ISO 19115-1: linaje, extensión y sistema de referencia | [ISO/TC 211](https://committee.iso.org/sites/tc211/home/projects/projects---complete-list/iso-19115-1.html) | Extracto del buscador |
| UN/LOCODE: función, subdivisión y coordenadas que pueden faltar | [Recomendación 16](https://vocab-locode-40898c.opensource.unicc.org/recommendation16) · [descripción del conjunto](https://datahub.io/core/un-locode) | Extracto del buscador |
| Google: 30 días para coordenadas; identificador de lugar sin plazo | [Políticas de Geocoding](https://developers.google.com/maps/documentation/geocoding/policies) | Extracto del buscador; los términos vigentes se leyeron para [ADR-MDM-004](../../reference/architecture/adrs/MDM-004-geocodificacion-con-amazon-location.es.md) |
| Ubicación como maestro de transporte en SAP, ubicación compartida en Oracle TCA, UPU S42 y EPSG:4326 | — | **Conocimiento general, sin verificar** |
| Región, provincia y comuna en Chile: 16, 56 y 346, con su Código Único Territorial | [Decreto 1115 del Ministerio del Interior](https://www.bcn.cl/leychile/navegar?idNorma=1123248), publicado el 2018-09-21 | Leído; cotejado con sus tablas. Sin verificar que ninguna norma posterior lo cambie ([G-746](../../GAPS.md)) |

## 11. Historial de cambios

| Versión | Fecha | Autor | Cambios |
| :--- | :--- | :--- | :--- |
| 0.8.0 | 2026-12-26 | aarroyo, con Claude Code | Etapa 7 construida: sucesiones con direcciones afectadas, zonas postales y edición de nombres ([D-079](../../DECISIONS.md#decisiones-locales)). La 6 queda en espera |
| 0.7.0 | 2026-12-26 | aarroyo, con Claude Code | Etapa 5 construida: geocodificación con Amazon Location ([D-078](../../DECISIONS.md#decisiones-locales)) |
| 0.6.0 | 2026-12-25 | aarroyo, con Claude Code | Etapa 4 construida: puertos, importación con revisión y eventos de lugares y ubicaciones ([D-077](../../DECISIONS.md#decisiones-locales)) |
| 0.5.0 | 2026-12-25 | aarroyo, con Claude Code | Etapa 3 construida: `Location` con punto e identificadores, y su ADR aceptado en este repositorio ([D-076](../../DECISIONS.md#decisiones-locales)) |
| 0.4.0 | 2026-12-25 | aarroyo, con Claude Code | Etapa 2 construida: dirección con `geoPlaceId`, sin columnas peruanas, y formato de Perú y Chile |
| 0.3.0 | 2026-12-25 | aarroyo, con Claude Code | Etapa 1 construida: ocho lecturas en `mdm-api`, con Perú y Chile |
| 0.2.1 | 2026-12-25 | aarroyo, con Claude Code | Etapa 0: borrador del ADR, enmienda de ADR-MDM-002 y un solo OpenAPI |
| 0.2.0 | 2026-12-25 | aarroyo, con Claude Code | Aprobadas las siete decisiones ([D-075](../../DECISIONS.md#decisiones-locales)) |
| 0.1.0 | 2026-12-25 | aarroyo, con Claude Code | Versión inicial, a pedido del propietario |

---

<p align="center">
  <strong>© Organización S.A.</strong> · RUC 20100412447 · Operador Logístico Aduanero desde 1978
</p>
