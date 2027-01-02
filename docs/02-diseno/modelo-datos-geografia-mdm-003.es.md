# Modelo de Datos — MDM: geografía de la suite

<p align="right">
  <img src="https://img.shields.io/badge/ORG%20S.A.-Operador_Log%C3%ADstico_Aduanero-0f3e67?style=for-the-badge&logoColor=white" alt="Organización S.A.">
  <img src="https://img.shields.io/badge/Estado-Borrador-825500?style=flat-square" alt="Estado">
  <img src="https://img.shields.io/badge/Versi%C3%B3n-0.20.0-042139?style=flat-square" alt="Versión">
</p>

> **Artefacto:** Modelo de Datos (lógico y físico)
> **Identificador:** `MD-MDM-003`
> **Fase:** 2 — Diseño y Arquitectura
> **Alcance:** local
> **Estado:** Borrador — modelo lógico y físico redactados; construido lo multipaís (§5.10, [D-069](../../DECISIONS.md#decisiones-locales)) y los lugares, niveles, nombres y códigos (§5.1 a §5.4, [D-075](../../DECISIONS.md#decisiones-locales)), y los puertos, las importaciones y el outbox (§5.7, §5.8 y §5.13, [D-077](../../DECISIONS.md#decisiones-locales)); falta el resto (Fase 3), la medición de índices y la aprobación del gate
> **Deriva de:** [PRD-MDM-002](../01-concepcion/prd-mdm-002.es.md) · [ADR-MDM-002](../../reference/architecture/adrs/MDM-002-modelo-geografico-de-la-suite.es.md) (`Borrador`, detalle local) · [ADR-0266](https://github.com/organizacion-peru/organizacion-arch/blob/main/reference/architecture/adrs/core/0266-la-geografia-de-la-suite-es-un-maestro-de-mdm-con-codigos-oficiales.es.md) (`Aceptado`, núcleo)
> **Contrato que lo usa:** [API-MDM-003](../03-construccion/contrato-api-geografia-mdm-003.es.md) · [OpenAPI](./openapi-geografia-mdm-003.yaml)
> **Normas que aplica:** [ADR-0229](https://github.com/organizacion-peru/organizacion_arch/blob/main/reference/architecture/adrs/core/0229-modelo-datos-logico-fisico-fase-diseno.es.md) (`Aceptado`; un modelo por PRD, §3.6; conceptos no portables, §3.5) · [ADR-0031](https://github.com/organizacion-peru/organizacion_arch/blob/main/reference/architecture/adrs/core/0031-esquema-por-contexto-catalogo-eventos-dominio.es.md) (`Aceptado`; esquema por contexto) · [ADR-0054](https://github.com/organizacion-peru/organizacion_arch/blob/main/reference/architecture/adrs/core/0054-estandares-diseno-normalizacion-base-datos.es.md) (`Aceptado`; `PascalCase`, `Id`) · [ADR-0051](https://github.com/organizacion-peru/organizacion_arch/blob/main/reference/architecture/adrs/core/0051-estrategia-motor-base-datos-empresarial.es.md) (`Aceptado`; SQL Server en .NET) · [ADR-0098](https://github.com/organizacion-peru/organizacion_arch/blob/main/reference/architecture/adrs/core/0098-comunicacion-entre-agregados-intra-servicio.es.md) (`Aceptado`; un agregado por transacción)
> **Convenciones locales que sigue:** [ADR-MDM-001](../../reference/architecture/adrs/MDM-001-nomenclatura-y-conceptos-no-portables-de-mdm.es.md) (`Borrador`): inglés, `PascalCase`, tablas en plural, `UX_`/`IX_`/`CK_`, `datetimeoffset(3)`, `Guid` asignado por la aplicación y `Version bigint` como token
> **Hub del área:** [MDM — Datos Maestros](./hub-mdm.es.md)

---

Este modelo describe **lo que el contexto `Geography` de MDM persiste** para servir el contrato [API-MDM-003](../03-construccion/contrato-api-geografia-mdm-003.es.md). Es el modelo de datos de PRD-MDM-002 (un modelo por PRD, ADR-0229 §3.6). **Qué está construido:** `Countries`, `mdm_regional.Currencies`, `mdm_regional.CountrySettings` y sus dos listas, y `mdm.UnitsOfMeasure`, por orden del propietario ([D-069](../../DECISIONS.md#decisiones-locales)); su autoridad es la migración `DatosDeReferenciaMultipais`. También `GeoPlaces`, `GeoPlaceNames`, `OfficialCodes`, `CodeSchemes`, `SourceLicenses`, `CountryTerritorialSchemas` y `CountryTerritorialLevels`, solo para leer y por orden del propietario ([D-075](../../DECISIONS.md#decisiones-locales)); su autoridad es la migración `LugaresDeGeografia`. Y `AddressFormats` con `AddressFormatFields` (§5.2), de la migración `DireccionNeutral`. **El resto es solo diseño** y no se construye mientras ADR-MDM-002 siga en `Borrador` ([D-047](../../DECISIONS.md#decisiones-locales)).

## 1. Metadatos

| Campo | Valor |
| :--- | :--- |
| Identificador | `MD-MDM-003` |
| Versión | 0.18.0 |
| Estado | Borrador |
| PRD | [PRD-MDM-002](../01-concepcion/prd-mdm-002.es.md) |
| Motor | SQL Server ([D-008](../../DECISIONS.md#decisiones-locales), ADR-0051); versión e instancia de MDM sin decidir ([G-321](../../GAPS.md)) |
| Esquema | `mdm_geo` (MDM-002 D1; ADR-0031), separado de `mdm` (partes) |
| Autor | Agente `organizacion-dev-backend-dotnet` |
| Aprobadores | Arquitectura MDM y responsable del catálogo geográfico ([D-048](../../DECISIONS.md#decisiones-locales) punto 5) |

## 2. Alcance

### 2.1 Qué modela

| Agregado (ADR-0098) | Tablas | Raíz y token |
| :--- | :--- | :--- |
| `GeoPlace` | `GeoPlaces`, `GeoPlaceNames`, `OfficialCodes`, `TradeLocationFunctions`, `GeoPlaceHistoryEntries` | `GeoPlaces.Version` |
| `Country` (identidad ISO) | `Countries` | `Countries.Version` |
| `CountrySettings` (otro contexto, `mdm_regional`) | `CountrySettings`, `CountrySettingsCurrencies`, `CountrySettingsTimeZones` | `CountrySettings.Version` |
| `Currency` | `Currencies` | `Currencies.Version` |
| `CountryTerritorialSchema` | `CountryTerritorialSchemas`, `CountryTerritorialLevels` | `CountryTerritorialSchemas.Version` |
| `AddressFormat` | `AddressFormats`, `AddressFormatFields` | `AddressFormats.Version` |
| `CodeScheme` | `CodeSchemes` | `CodeSchemes.Version` |
| `CodeCorrespondence` | `CodeCorrespondences` | `CodeCorrespondences.Version` |
| `Succession` | `Successions`, `SuccessionParticipants`, `SuccessionAddressReviews` | `Successions.Version` |
| `PostalZone` | `PostalZones`, `PostalZonePlaces` | `PostalZones.Version` |
| `ImportBatch` | `ImportBatches`, `ImportDiffs` | `ImportBatches.Version` |
| `SourceLicense` | `SourceLicenses` | `SourceLicenses.Version` |

`GeoPlaceHistoryEntries` (bitácora, RNF-GEO-01) y `SuccessionAddressReviews` (lista de direcciones afectadas, RF-GEO-010) no estaban en la lista inicial del encargo; se añaden porque el contrato las necesita.

### 2.2 Qué no modela

- **La dirección** (calle, número): es del maestro de partes, esquema `mdm` ([DOM-MDM-002](./modelo-dominio-organizacion-erp-mdm-002.es.md)). Su columna `GeoPlaceId` ya existe en `mdm.Establishments` y apunta a `GeoPlaces` (`FK_Establishments_GeoPlaceId`), sin columnas de un país; aquí solo se guarda la **decisión** de revisión.
- **Coordenadas de cada dirección** (RF-GEO-015, RF-GEO-016): son de la ubicación del tenant (§5.12), también las geocodificadas. Aquí solo está la fuente que dice si se pueden conservar.
- **El archivo de aterrizaje**: se guarda fuera de la base (ubicación por decidir, [G-627](../../GAPS.md)); la tabla conserva su huella, tamaño y referencia.
- **Outbox de eventos**: pendiente para todo MDM ([G-312](../../GAPS.md)).

### 2.3 Principios

1. **Nada se borra** (RN-GEO-02): no hay `DELETE` desde la aplicación; las claves foráneas son `NO ACTION`.
2. **Un código, un lugar, para siempre** (RN-GEO-01): la unicidad de `(SchemeId, Value)` **no** es filtrada.
3. **Vigencia por fechas**, con los únicos filtrados sobre «abierto» (`ValidTo IS NULL`): un predicado de índice filtrado no puede depender de la fecha de hoy.
4. **La ruta es derivada y estable**: segmento fijado al alta; solo se reescribe al reubicar una hoja (PL-12).
5. **Fuente y licencia en cada dato importado** (ADR-0266 D7): códigos, nombres, puntos, correspondencias y zonas llevan `SourceLicenseId` y `SourceVersion`.
6. **Enumeraciones como `tinyint` con `CK_`** y su significado en el dominio (ADR-0229, Anexo A: lista cerrada); la API expone el nombre en inglés.

## 3. Diagrama entidad-relación

```mermaid
erDiagram
    GeoPlaces ||--o| Countries : "es el país"
    Countries ||--o| CountryTerritorialSchemas : "política territorial"
    CountryTerritorialSchemas ||--o{ CountryTerritorialLevels : "escalera"
    Countries ||--o| AddressFormats : "formato de dirección"
    AddressFormats ||--|{ AddressFormatFields : "partes"
    CountrySettings ||--|{ CountrySettingsCurrencies : "monedas en uso"
    Currencies ||--o{ CountrySettingsCurrencies : "moneda"
    CountrySettings ||--|{ CountrySettingsTimeZones : "zonas horarias"
    CodeSchemes ||--o{ CountryTerritorialLevels : "esquema canónico del nivel"
    GeoPlaces ||--o{ GeoPlaces : "padre de"
    GeoPlaces ||--o{ GeoPlaceNames : "nombres"
    GeoPlaces ||--o{ OfficialCodes : "códigos"
    CodeSchemes ||--o{ OfficialCodes : "esquema"
    GeoPlaces ||--o{ TradeLocationFunctions : "funciones UNECE"
    GeoPlaces ||--o{ GeoPlaceHistoryEntries : "bitácora"
    CodeSchemes ||--o{ CodeCorrespondences : "origen y destino"
    Successions ||--|{ SuccessionParticipants : "participantes"
    GeoPlaces ||--o{ SuccessionParticipants : "participa en"
    Successions ||--o{ SuccessionAddressReviews : "direcciones afectadas"
    PostalZones ||--o{ PostalZonePlaces : "cubre"
    GeoPlaces ||--o{ PostalZonePlaces : "está en"
    ImportBatches ||--o{ ImportDiffs : "diferencias"
    ImportBatches o|--o{ Successions : "propuesta por"
    SourceLicenses ||--o{ OfficialCodes : "fuente"
    SourceLicenses ||--o{ GeoPlaceNames : "fuente"
    SourceLicenses ||--o{ ImportBatches : "fuente"
    SourceLicenses ||--o{ CodeSchemes : "fuente por defecto"

    GeoPlaces {
        uniqueidentifier Id PK
        tinyint PlaceType
        uniqueidentifier CountryPlaceId FK
        uniqueidentifier ParentId FK
        tinyint LevelOrder
        varchar PathSegment
        varchar Path
        nvarchar OfficialName
        nvarchar NormalizedName
        tinyint Status
        date ValidFrom
        date ValidTo
        decimal Latitude
        decimal Longitude
        geography Point
        bigint Version
    }
    Countries {
        uniqueidentifier Id PK
        char Alpha2 UK
        char Alpha3 UK
        char NumericCode UK
        nvarchar OfficialName
        bigint Version
    }
    CountryTerritorialSchemas {
        uniqueidentifier CountryId PK
        bit UsesPostalCode
        nvarchar PostalCodePattern
        bigint Version
    }
    CountrySettings {
        char CountryCode PK
        varchar FormatLocale
        tinyint MeasurementSystemId
        tinyint WeekStart
        tinyint ClockCycleId
        bigint Version
    }
    CountrySettingsCurrencies {
        char CountryCode PK
        char CurrencyCode PK
        tinyint Position
    }
    CountrySettingsTimeZones {
        char CountryCode PK
        varchar TimeZone PK
        tinyint Position
    }
    Currencies {
        uniqueidentifier Id PK
        char Code UK
        char NumericCode UK
        tinyint MinorUnits
        bit IsActive
        bigint Version
    }
    AddressFormats {
        uniqueidentifier CountryId PK,FK
        bigint Version
    }
    AddressFormatFields {
        uniqueidentifier CountryId PK,FK
        tinyint FieldId PK
        tinyint LineNumber
        tinyint Position
        nvarchar Label
        bit IsRequired
    }
    CountryTerritorialLevels {
        uniqueidentifier Id PK
        uniqueidentifier CountryId FK
        tinyint LevelOrder
        char CanonicalLabel
        nvarchar LocalLabel
        uniqueidentifier CanonicalSchemeId FK
        bit IsAddressLevel
    }
    OfficialCodes {
        uniqueidentifier Id PK
        uniqueidentifier GeoPlaceId FK
        uniqueidentifier SchemeId FK
        varchar Value
        date ValidFrom
        date ValidTo
        uniqueidentifier SourceLicenseId FK
    }
    GeoPlaceNames {
        uniqueidentifier Id PK
        uniqueidentifier GeoPlaceId FK
        nvarchar Name
        nvarchar NormalizedName
        varchar LanguageCode
        tinyint Kind
        date ValidTo
    }
    CodeSchemes {
        uniqueidentifier Id PK
        varchar Code
        varchar ValuePattern
        tinyint PrefixRule
        bit IsCanonical
        bigint Version
    }
    CodeCorrespondences {
        uniqueidentifier Id PK
        uniqueidentifier FromSchemeId FK
        varchar FromValue
        uniqueidentifier ToSchemeId FK
        varchar ToValue
        tinyint Kind
        bigint Version
    }
    Successions {
        uniqueidentifier Id PK
        tinyint TypeId
        tinyint StatusId
        nvarchar LegalAct
        date EffectiveOn
        bigint Version
    }
    SuccessionParticipants {
        uniqueidentifier Id PK
        uniqueidentifier SuccessionId FK
        uniqueidentifier GeoPlaceId FK
        tinyint RoleId
        bit ContinuesAfter
    }
    SuccessionAddressReviews {
        uniqueidentifier SuccessionId PK
        uniqueidentifier OwnerId PK
        uniqueidentifier TenantId FK
        tinyint OwnerTypeId
        tinyint DecisionId
    }
    TradeLocationFunctions {
        uniqueidentifier GeoPlaceId PK
        char FunctionCode PK
    }
    PostalZones {
        uniqueidentifier Id PK
        uniqueidentifier CountryPlaceId FK
        varchar Code
        date ValidTo
        bigint Version
    }
    PostalZonePlaces {
        uniqueidentifier PostalZoneId PK
        uniqueidentifier GeoPlaceId PK
    }
    ImportBatches {
        uniqueidentifier Id PK
        uniqueidentifier SourceLicenseId FK
        binary FileSha256
        tinyint Status
        bigint Version
    }
    ImportDiffs {
        uniqueidentifier Id PK
        uniqueidentifier ImportBatchId FK
        tinyint DiffKind
        nvarchar PayloadJson
        tinyint Decision
    }
    SourceLicenses {
        uniqueidentifier Id PK
        varchar Code
        tinyint Redistribution
        bigint Version
    }
    GeoPlaceHistoryEntries {
        uniqueidentifier Id PK
        uniqueidentifier GeoPlaceId FK
        datetimeoffset OccurredAt
        tinyint Action
    }
```

`SuccessionAddressReviews.OwnerId` **no** es clave foránea: es una sede o una ubicación, que son de otro contexto y se referencian solo por identificador (MDM-002 D1, ADR-0098). `CodeCorrespondences` referencia valores, no filas de `OfficialCodes` (MDM-002 D5): la existencia del código se comprueba al escribir.

## 4. Catálogo de entidades

| Tabla | Propósito | Clave de negocio | Clave técnica |
| :--- | :--- | :--- | :--- |
| `GeoPlaces` | Un lugar por unidad territorial: país, división, localidad o lugar de comercio (MDM-002 D3, D7) | Código canónico vigente; `Path` | `Id` |
| `Countries` | Identidad ISO 3166-1 del país | `Alpha2`; `Alpha3`; `NumericCode` | `Id` = `GeoPlaces.Id` del país (1:1) |
| `mdm_regional.CountrySettings` | Configuración regional de un país: formato, medidas, semana y reloj (D-070). No es un lugar | `CountryCode` | `CountryCode` |
| `mdm_regional.CountrySettingsCurrencies` · `mdm_regional.CountrySettingsTimeZones` | Monedas y zonas horarias del país, en orden de preferencia | (`CountryCode`, `CurrencyCode`) · (`CountryCode`, `TimeZone`) | Compuesta |
| `mdm_regional.Currencies` | Monedas de ISO 4217 (D-068) | `Code` | `Id` |
| `CountryTerritorialSchemas` | Política territorial del país (MDM-002 D2, D8) | — | `CountryId` (1:1) |
| `AddressFormats` · `AddressFormatFields` | Formato de dirección del país y sus partes | `CountryId` · (`CountryId`, `FieldId`) | `CountryId` · (`CountryId`, `FieldId`) |
| `CountryTerritorialLevels` | Niveles de la escalera del país | (`CountryId`, `LevelOrder`) | `Id` |
| `GeoPlaceNames` | Nombres oficiales, alternativos, transliterados e históricos por idioma (RF-GEO-018) | (`GeoPlaceId`, `LanguageCode`, `Kind`, `NormalizedName`) vigente | `Id` |
| `CodeSchemes` | Catálogo de esquemas de código (MDM-002 D4) | `Code` | `Id` |
| `OfficialCodes` | Códigos oficiales con esquema, vigencia, fuente y licencia (MDM-002 D4) | (`SchemeId`, `Value`) | `Id` |
| `CodeCorrespondences` | Correspondencias entre códigos de esquemas distintos (MDM-002 D5) | (`FromSchemeId`, `FromValue`, `ToSchemeId`, `ToValue`) vigente | `Id` |
| `Successions` | Sucesión territorial con norma legal, fecha de efecto y decisión (MDM-002 D6) | — | `Id` |
| `SuccessionParticipants` | Predecesores, sucesores y sujeto de una sucesión | (`SuccessionId`, `GeoPlaceId`, `Role`) | `Id` |
| `SuccessionAddressReviews` | Lista de direcciones afectadas y su decisión (RF-GEO-010) | (`SuccessionId`, `PartyId`, `EstablishmentId`) | `Id` |
| `TradeLocationFunctions` | Funciones UNECE de un lugar de comercio (MDM-002 D7) | (`GeoPlaceId`, `FunctionCode`) | Compuesta |
| `PostalZones` | Zona postal de un país (MDM-002 D8) | (`CountryPlaceId`, `Code`) vigente | `Id` |
| `PostalZonePlaces` | Relación M:N zona ↔ lugar | (`PostalZoneId`, `GeoPlaceId`) | Compuesta |
| `ImportBatches` | Lote de importación: aterrizaje y estado (MDM-002 D10) | (`SourceLicenseId`, `FileSha256`) | `Id` |
| `ImportDiffs` | Diferencias de un lote frente al canónico | (`ImportBatchId`, `LineNumber`, `DiffKind`) | `Id` |
| `SourceLicenses` | Fuente con su licencia, atribución y evidencia (ADR-0266 D7) | `Code` | `Id` |
| `GeoPlaceHistoryEntries` | Bitácora append-only de cada cambio del lugar (RNF-GEO-01) | — | `Id` |

## 5. Modelo físico por tabla

Todas las tablas en `mdm_geo`. **Columnas transversales** (se omiten en cada tabla): `CreatedAt datetimeoffset(3) NOT NULL`, `CreatedBy nvarchar(200) NOT NULL`, `UpdatedAt datetimeoffset(3) NOT NULL`, `UpdatedBy nvarchar(200) NOT NULL` en todas salvo `GeoPlaceHistoryEntries`, `TradeLocationFunctions` y `PostalZonePlaces`; y `Version bigint NOT NULL` con `CK_<Tabla>_Version` (`Version >= 1`) en las raíces de agregado (§2.1). `Id` es `uniqueidentifier` asignado por la aplicación (ADR-MDM-001 D3, `Borrador`).

**Intercalaciones.** Nombres para mostrar: `Latin1_General_100_CI_AS`, como MDM-001 D1. Columnas de código, ruta y nombre normalizado: `Latin1_General_100_BIN2`, porque la aplicación ya las normaliza (mayúsculas, sin tildes) y la comparación binaria hace exacta la unicidad y eficiente el `LIKE 'prefijo%'`.

### 5.1 `GeoPlaces`

Construida, con estas diferencias ([D-077](../../DECISIONS.md#decisiones-locales)): faltan `Point` y `SiteKind`; `PointPrecision` y `UneceStatus` se llaman `PointPrecisionId` y `UneceStatusId` (`tinyint`), y se añade `TradeOriginId` (1 `Unece`, 2 `Manual`). `CK_GeoPlaces_Point` exige punto completo o ninguno; `CK_GeoPlaces_Trade`, origen siempre y estado UNECE si lo hay, solo en `TradeLocation`. Un puerto puede no tener estado, porque UNECE publica algunos sin él; los catorce estados son los de `CK_GeoPlaces_UneceStatusId` ([D-123](../../DECISIONS.md#decisiones-locales)).

| Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- |
| `Id` | `uniqueidentifier` | No | PK |
| `TypeId` | `tinyint` | No | 1 `Country`, 2 `AdministrativeDivision`, 3 `Locality`, 4 `TradeLocation` (`CK_GeoPlaces_TypeId`) |
| `CountryPlaceId` | `uniqueidentifier` | No | FK a `GeoPlaces(Id)`; en el país, su propio `Id` (`CK_GeoPlaces_CountrySelf`: `TypeId <> 1 OR CountryPlaceId = Id`) |
| `ParentId` | `uniqueidentifier` | Sí | FK a `GeoPlaces(Id)`; nulo solo en el país (`CK_GeoPlaces_ParentRoot`: nulo si y solo si `TypeId = 1`) |
| `LevelOrder` | `tinyint` | Sí | 0 en el país; 1 a 6 en divisiones; nulo en localidades y lugares de comercio (`CK_GeoPlaces_LevelOrder`) |
| `PathSegment` | `varchar(40)` BIN2 | No | Código canónico al dar de alta; inmutable |
| `Path` | `varchar(400)` BIN2 | No | Ruta del padre + `/` + `PathSegment`; derivada por la aplicación |
| `Depth` | `tinyint` | No | Número de segmentos menos uno |
| `OfficialName` | `nvarchar(200)` CI_AS | No | Copia del nombre oficial vigente en `es` (o el idioma principal) para listar y ordenar sin unir |
| `NormalizedName` | `nvarchar(200)` BIN2 | No | Normalización de `OfficialName` (§2 del contrato) |
| `StatusId` | `tinyint` | No | 1 `Active`, 2 `Inactive`, 3 `Historical` (`CK_GeoPlaces_StatusId`) |
| `ValidFrom` | `date` | Sí | Existencia legal del lugar. Nulo si la fuente no lo dice: no se inventa |
| `ValidTo` | `date` | Sí | Obligatorio si `Historical` (`CK_GeoPlaces_HistoricalValidTo`); `ValidTo >= ValidFrom` (`CK_GeoPlaces_Validity`) |
| `Latitude` · `Longitude` | `decimal(9,6)` | Sí | WGS 84; ambos o ninguno (`CK_GeoPlaces_LatLon`); rangos ±90 y ±180 |
| `Point` | `geography` | Sí | `geography::Point(Latitude, Longitude, 4326)`, escrito por la aplicación en la misma transacción; concepto no portable (§7) |
| `PointPrecision` | `tinyint` | Sí | 1 `Exact`, 2 `Address`, 3 `Locality`, 4 `Area` |
| `PointSourceLicenseId` · `PointSourceVersion` | `uniqueidentifier` · `nvarchar(50)` | Sí | Fuente del punto; obligatoria si hay punto |
| `UneceStatus` | `char(2)` | Sí | Solo `TradeLocation` con UN/LOCODE (`CK_GeoPlaces_UneceStatus`: lista de estados y `TypeId = 4`) |
| `UneceStatusDate` | `date` | Sí | — |
| `IataCode` | `char(3)` | Sí | — |
| `SiteKind` | `tinyint` | Sí | Solo lugares propios `ORG-SITE`: 1 `Terminal` … 5 `Other` |
| `Version` | `bigint` | No | Token de concurrencia, `ETag` y `sequence` del `GeoPlaceEvent` |

`UsableInTradeDocuments` **no** se guarda: se deriva de `StatusId`, `UneceStatus` y las funciones (contrato §3.6), para que no diverja.

### 5.2 `Countries`, `CountryTerritorialSchemas` y `CountryTerritorialLevels`

Las tres están construidas. Un país sin escalera cargada no tiene fila en las dos últimas.

| Tabla | Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- | :--- |
| `Countries` | `Id` | `uniqueidentifier` | No | PK y FK a `GeoPlaces(Id)` (`FK_Countries_Id`): el país es un lugar de tipo `Country` con el mismo `Id` |
| | `Alpha2` · `Alpha3` · `NumericCode` | `char(2)` · `char(3)` · `char(3)` BIN2 | No | ISO 3166-1, cada uno único. `Alpha2` es el de la ruta `/countries/{countryCode}` |
| | `OfficialName` · `EnglishName` | `nvarchar(200)` CI_AS | No · Sí | — |
| | `StatusId` | `tinyint` | No | 1 `Active`, 2 `Inactive`, 3 `Historical` (`CK_Countries_StatusId`) |
| | `ValidFrom` · `ValidTo` | `date` | Sí | `CK_Countries_Validity`. Nulo si no se conoce: no se inventa |
| | `Version` | `bigint` | No | Token de concurrencia (`CK_Countries_Version`) |
| `CountryTerritorialSchemas` | `CountryId` | `uniqueidentifier` | No | PK y FK a `Countries(Id)` |
| | `UsesPostalCode` | `bit` | No | — |
| | `PostalCodePattern` | `nvarchar(200)` | Sí | Obligatorio si `UsesPostalCode = 1` (`CK_CountryTerritorialSchemas_PostalPattern`) |
| | `Version` | `bigint` | No | Token del agregado `CountryTerritorialSchema` |
| `CountryTerritorialLevels` | `Id` | `uniqueidentifier` | No | PK |
| | `CountryId` | `uniqueidentifier` | No | FK a `CountryTerritorialSchemas(CountryId)` |
| | `LevelOrder` | `tinyint` | No | 1 a 6 (`CK_CountryTerritorialLevels_LevelOrder`) |
| | `CanonicalLabel` | `char(4)` | No | `ADM1` … `ADM6`; coherente con `LevelOrder` (`CK_..._CanonicalLabel`) |
| | `LocalLabel` | `nvarchar(100)` | No | `Departamento`, `Provincia`, `Distrito` |
| | `CanonicalSchemeId` | `uniqueidentifier` | No | FK a `CodeSchemes(Id)` |
| | `IsAddressLevel` | `bit` | No | A lo sumo uno por país (índice único filtrado, §6) |

**`AddressFormats` y `AddressFormatFields` (construidas).** Dicen cómo se escribe una dirección del país y qué se exige ([ADR-MDM-002](../../reference/architecture/adrs/MDM-002-modelo-geografico-de-la-suite.es.md) D14). Un país sin fila usa el formato genérico, que está en el dominio y no en la base.

| Tabla | Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- | :--- |
| `AddressFormats` | `CountryId` | `uniqueidentifier` | No | PK y FK a `Countries(Id)` |
| | `Version` | `bigint` | No | Token del agregado (`CK_AddressFormats_Version`) |
| `AddressFormatFields` | `CountryId` · `FieldId` | `uniqueidentifier` · `tinyint` | No | PK. `FieldId`: 1 línea 1, 2 línea 2, 3 localidad, 4 región, 5 código postal (`CK_AddressFormatFields_FieldId`) |
| | `LineNumber` · `Position` | `tinyint` | No | Línea y orden dentro de ella, desde 1 (`CK_AddressFormatFields_LineNumber`); únicos por país (`UX_AddressFormatFields_CountryId_Line_Position`) |
| | `Label` | `nvarchar(100)` | No | Cómo se llama la parte en ese país: `Distrito`, `Comuna` |
| | `IsRequired` | `bit` | No | — |

En la 0.1.0 `Countries` era la política territorial y solo tenía fila si se había declarado la escalera. Un país existe aunque no tenga escalera, así que `Countries` pasa a ser su identidad y la política va aparte. Una fila en `CountryTerritorialSchemas` existe solo cuando la escalera se declaró (CO-06 con `If-None-Match: *`); su ausencia es `geo.country.schema_not_declared`.

### 5.3 `GeoPlaceNames`

| Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- |
| `Id` | `uniqueidentifier` | No | PK |
| `GeoPlaceId` | `uniqueidentifier` | No | FK a `GeoPlaces(Id)` |
| `Name` | `nvarchar(200)` CI_AS | No | Tal como lo publica la fuente, con tildes |
| `NormalizedName` | `nvarchar(200)` BIN2 | No | Mayúsculas, sin diacríticos, espacios colapsados |
| `LanguageCode` | `varchar(8)` | No | BCP 47 |
| `KindId` | `tinyint` | No | 1 `Official`, 2 `Alternative`, 3 `InternationalTrade`, 4 `Transliterated`, 5 `Short`, 6 `Historical` |
| `IsPreferred` | `bit` | No | — |
| `ValidFrom` · `ValidTo` | `date` | Sí | `CK_GeoPlaceNames_Validity`. `ValidFrom` nulo si no se conoce |
| `SourceLicenseId` · `SourceVersion` | `uniqueidentifier` · `nvarchar(50)` | No · Sí | FK a `SourceLicenses(Id)` |

### 5.4 `CodeSchemes` y `OfficialCodes`

| Tabla | Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- | :--- |
| `CodeSchemes` | `Id` | `uniqueidentifier` | No | PK |
| | `Code` | `varchar(30)` BIN2 | No | Inmutable |
| | `Name` · `Authority` · `Description` | `nvarchar(200)` · `nvarchar(100)` · `nvarchar(500)` | No · No · Sí | — |
| | `CountryPlaceId` | `uniqueidentifier` | Sí | FK a `GeoPlaces(Id)`; nulo = global |
| | `AppliesToCountry` · `AppliesToAdministrativeDivision` · `AppliesToLocality` · `AppliesToTradeLocation` | `bit` | No | Al menos uno (`CK_CodeSchemes_AppliesTo`) |
| | `ValuePattern` | `nvarchar(200)` | No | Expresión regular .NET; inmutable con códigos (`geo.scheme.in_use`) |
| | `MaxLength` | `tinyint` | No | 1 a 35 |
| | `PrefixRuleId` | `tinyint` | No | 0 `None`, 1 `CountryAlpha2`, 2 `ParentValue` |
| | `IsCanonical` | `bit` | No | — |
| | `DefaultSourceLicenseId` | `uniqueidentifier` | No | FK a `SourceLicenses(Id)` |
| | `IsActive` · `Version` | `bit` · `bigint` | No | — |
| `OfficialCodes` | `Id` | `uniqueidentifier` | No | PK |
| | `GeoPlaceId` | `uniqueidentifier` | No | FK a `GeoPlaces(Id)` |
| | `SchemeId` | `uniqueidentifier` | No | FK a `CodeSchemes(Id)` |
| | `Value` | `varchar(35)` BIN2 | No | Normalizado |
| | `ValidFrom` · `ValidTo` | `date` | Sí | `CK_OfficialCodes_Validity`. `ValidFrom` nulo si no se conoce |
| | `SourceLicenseId` · `SourceVersion` | `uniqueidentifier` · `nvarchar(50)` | No · Sí | FK a `SourceLicenses(Id)` |
| | `ImportBatchId` | `uniqueidentifier` | Sí | FK a `ImportBatches(Id)`; lote que lo trajo. Sin construir: llega con las importaciones |

### 5.5 `CodeCorrespondences`

| Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- |
| `Id` | `uniqueidentifier` | No | PK |
| `FromSchemeId` · `ToSchemeId` | `uniqueidentifier` | No | FK a `CodeSchemes(Id)` |
| `FromValue` · `ToValue` | `varchar(35)` BIN2 | No | `CK_CodeCorrespondences_NotSelf`: los dos extremos no son iguales |
| `Kind` | `tinyint` | No | 1 `Equivalent`, 2 `PartOf`, 3 `Overlaps` |
| `ValidFrom` · `ValidTo` | `date` | No · Sí | — |
| `Note` | `nvarchar(500)` | Sí | — |
| `SourceLicenseId` | `uniqueidentifier` | No | FK |
| `Version` | `bigint` | No | — |

### 5.6 `Successions`, `SuccessionParticipants` y `SuccessionAddressReviews`

Construidas el 2026-12-26 ([D-079](../../DECISIONS.md#decisiones-locales)). `GeoPlaceSuccessors` (`GeoPlaceId`, `SuccessorId`; PK compuesta) guarda qué lugares siguen a uno histórico. Las direcciones afectadas no tienen tabla: se calculan al leer.

| Tabla | Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- | :--- |
| `Successions` | `Id` | `uniqueidentifier` | No | PK |
| | `TypeId` | `tinyint` | No | 1 `Creation`, 2 `Split`, 3 `Merge`, 4 `Rename`, 5 `Recoding`, 6 `Reassignment` |
| | `StatusId` | `tinyint` | No | 1 `Proposed`, 2 `Approved`, 3 `Applied`, 4 `Rejected` |
| | `LegalAct` | `nvarchar(300)` | No | — |
| | `EffectiveOn` | `date` | No | — |
| | `Note` | `nvarchar(500)` | Sí | — |
| | `ProposedAt` · `ProposedBy` | `datetimeoffset(3)` · `nvarchar(100)` | No | — |
| | `DecidedAt` · `DecidedBy` · `DecisionReason` | `datetimeoffset(3)` · `nvarchar(100)` · `nvarchar(500)` | Sí | Obligatorios salvo en `Proposed` (`CK_Successions_Decision`); quien decide no es quien propuso (`CK_Successions_DecidedBy`); motivo obligatorio en `Rejected` |
| | `Version` | `bigint` | No | — |
| `SuccessionParticipants` | `Id` | `uniqueidentifier` | No | PK |
| | `SuccessionId` · `GeoPlaceId` | `uniqueidentifier` | No | FK |
| | `Position` | `tinyint` | No | Orden en que se propuso |
| | `RoleId` | `tinyint` | No | 1 `Predecessor`, 2 `Successor`, 3 `Subject` |
| | `ContinuesAfter` | `bit` | Sí | Solo `Predecessor` (`CK_SuccessionParticipants_Continues`) |
| | `NewParentId` · `NewSchemeCode` · `NewCodeValue` · `NewOfficialName` | `uniqueidentifier` · `varchar(30)` · `varchar(35)` · `nvarchar(200)` | Sí | Solo `Subject` según el tipo |
| | `PreviousParentId` | `uniqueidentifier` | Sí | FK a `GeoPlaces(Id)`. El padre que tenía, anotado al aplicar un `Reassignment` (`CK_SuccessionParticipants_PreviousParent`); con él se sabe de quién colgaba antes ([D-104](../../DECISIONS.md#decisiones-locales)) |
| | `AppliedAt` | `datetimeoffset(3)` | Sí | Marca la aplicación idempotente al lugar |
| | `Attempts` · `FailedAt` · `FailureReason` | `tinyint` · `datetimeoffset(3)` · `varchar(100)` | No · Sí · Sí | Con `FailedAt` ya no se reintenta solo |
| `mdm.SuccessionAddressReviews` | `SuccessionId` · `OwnerId` | `uniqueidentifier` | No | PK compuesta. `OwnerId` es la sede o la ubicación, sin FK |
| | `TenantId` | `uniqueidentifier` | No | FK al tenant dueño |
| | `OwnerTypeId` | `tinyint` | No | 1 `Establishment`, 2 `Location` |
| | `DecisionId` | `tinyint` | No | 1 `Reassign`, 2 `Keep` |
| | `TargetPlaceId` | `uniqueidentifier` | Sí | FK a `GeoPlaces(Id)`; solo y siempre con `Reassign` (`CK_SuccessionAddressReviews_Decision`) |
| | `ResolvedAt` · `ResolvedBy` · `Reason` | `datetimeoffset(3)` · `nvarchar(100)` · `nvarchar(500)` | No · No · Sí | — |

### 5.7 `TradeLocationFunctions`, `PostalZones` y `PostalZonePlaces`

Construidas las tres; las zonas postales, el 2026-12-26 ([D-079](../../DECISIONS.md#decisiones-locales)). Un país no tiene dos zonas abiertas con el mismo código (`UX_PostalZones_Country_Code_Open`).

| Tabla | Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- | :--- |
| `TradeLocationFunctions` | `GeoPlaceId` | `uniqueidentifier` | No | PK compuesta; FK a `GeoPlaces(Id)` |
| | `FunctionCode` | `char(1)` | No | PK compuesta; `0`–`8`, `A`, `B` (`CK_TradeLocationFunctions_Code`) |
| `PostalZones` | `Id` | `uniqueidentifier` | No | PK |
| | `CountryPlaceId` | `uniqueidentifier` | No | FK a `Countries(Id)`: exige escalera declarada |
| | `Code` | `varchar(20)` BIN2 | No | Validado contra `Countries.PostalCodePattern` |
| | `ValidFrom` · `ValidTo` | `date` | No · Sí | — |
| | `SourceLicenseId` · `SourceVersion` | `uniqueidentifier` · `nvarchar(50)` | No · Sí | — |
| | `Version` | `bigint` | No | — |
| `PostalZonePlaces` | `PostalZoneId` · `GeoPlaceId` | `uniqueidentifier` | No | PK compuesta; FK a sus tablas |

### 5.8 `ImportBatches`, `ImportDiffs` y `SourceLicenses`

Construidas, con estas diferencias ([D-077](../../DECISIONS.md#decisiones-locales)):

- **El archivo se guarda en la base**, en `ImportFiles` (`ImportId` PK y FK, `Content varbinary(max)`), aparte del lote para no leerlo al listar. No hay `LandingRef`.
- **`ImportBatches`:** `CountryCode char(2)` en lugar de `CountryPlaceId`; `FormatId` y `StatusId`; se añade `FailureReason`. No hay `CatalogWatermark`. `CK_ImportBatches_DecidedBy` impide que decida quien subió el archivo.
- **`ImportDiffs`:** `Before`, `After` y `Published` en lugar de `PayloadJson`; `BaselineVersion` guarda la versión del lugar al comparar, y una diferencia sobre un lugar que cambió después no se aplica.

| Tabla | Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- | :--- |
| `ImportBatches` | `Id` | `uniqueidentifier` | No | PK |
| | `SourceLicenseId` | `uniqueidentifier` | No | FK |
| | `SourceVersion` | `nvarchar(50)` | No | `UN/LOCODE 2025-1` |
| | `DataCutoffDate` | `date` | No | Fecha de corte del dato (RF-GEO-008) |
| | `Format` | `tinyint` | No | Formatos del contrato §5.7 |
| | `CountryPlaceId` | `uniqueidentifier` | Sí | Alcance opcional |
| | `FileName` · `FileSha256` · `FileSizeBytes` · `LandingRef` | `nvarchar(260)` · `binary(32)` · `bigint` · `nvarchar(400)` | No | `LandingRef` apunta al archivo fuera de la base ([G-627](../../GAPS.md)) |
| | `Status` | `tinyint` | No | 1 `Received` … 9 `Rejected` |
| | `CatalogWatermark` | `bigint` | No | Marca del canónico al calcular las diferencias; si cambió al aprobar → `geo.import.stale` |
| | `AddedCount` · `ChangedCount` · `RemovedCount` · `SuccessionCount` · `ErrorCount` · `PendingDecisionCount` · `AppliedCount` · `FailedCount` | `int` | No | Recuentos mantenidos por el lote |
| | `UploadedAt` · `UploadedBy` | `datetimeoffset(3)` · `nvarchar(200)` | No | — |
| | `DecidedAt` · `DecidedBy` · `DecisionReason` | `datetimeoffset(3)` · `nvarchar(200)` · `nvarchar(500)` | Sí | — |
| | `Version` | `bigint` | No | — |
| `ImportDiffs` | `Id` | `uniqueidentifier` | No | PK |
| | `ImportBatchId` | `uniqueidentifier` | No | FK |
| | `LineNumber` | `int` | No | — |
| | `DiffKind` | `tinyint` | No | 1 `Added`, 2 `Changed`, 3 `Removed`, 4 `SuccessionProposed`, 5 `Error` |
| | `TargetGeoPlaceId` | `uniqueidentifier` | Sí | FK a `GeoPlaces(Id)` |
| | `SchemeId` · `CodeValue` | `uniqueidentifier` · `varchar(35)` | Sí | — |
| | `PayloadJson` | `nvarchar(max)` | No | `before` y `after`; `CK_ImportDiffs_PayloadJson`: `ISJSON(PayloadJson) = 1` |
| | `RequiresDecision` | `bit` | No | — |
| | `Decision` · `DecidedBy` · `DecidedAt` | `tinyint` · `nvarchar(200)` · `datetimeoffset(3)` | Sí | 1 `Accept`, 2 `Exclude` |
| | `ApplyStatus` · `ApplyError` | `tinyint` · `nvarchar(500)` | No · Sí | 1 `Pending`, 2 `Applied`, 3 `Failed`, 4 `Skipped` |
| `SourceLicenses` | `Id` | `uniqueidentifier` | No | PK |
| | `Code` | `varchar(20)` BIN2 | No | `ISO`, `UNECE`, `INEI`, `RENIEC`, `SUNAT`, `SERPOST`, `GEONAMES`, `ORG`, `MININTERIOR_CL`. Cargadas: `ISO`, `INEI` y `MININTERIOR_CL` |
| | `Authority` · `LicenseName` · `LicenseUrl` · `AttributionText` | `nvarchar(100)` · `nvarchar(200)` · `nvarchar(400)` · `nvarchar(500)` | No · No · Sí · Sí | — |
| | `RedistributionId` | `tinyint` | No | 1 `InternalOnly` (defecto, D-048), 2 `Redistributable`, 3 `RedistributableWithAttribution` |
| | `ConfirmedOn` · `EvidenceRef` | `date` · `nvarchar(400)` | Sí | Obligatorios si `RedistributionId <> 1` (`CK_SourceLicenses_Evidence`) |
| | `PermitsStorage` | `bit` | No | La licencia permite conservar el dato sin plazo; con evidencia (`CK_SourceLicenses_Storage`). Solo `AMAZON_LOCATION` |
| | `Version` | `bigint` | No | — |

### 5.9 `GeoPlaceHistoryEntries`

| Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- |
| `Id` | `uniqueidentifier` | No | PK |
| `GeoPlaceId` | `uniqueidentifier` | No | FK |
| `OccurredAt` · `Actor` | `datetimeoffset(3)` · `nvarchar(200)` | No | — |
| `Action` | `tinyint` | No | `Created`, `Renamed`, `NamesChanged`, `CodesChanged`, `Deactivated`, `Reactivated`, `Moved`, `GeoReferenceChanged`, `TradeAttributesChanged`, `Succeeded` |
| `PlaceVersion` | `bigint` | No | Versión del lugar tras el cambio |
| `Reason` | `nvarchar(500)` | Sí | — |
| `SourceLicenseId` · `ImportBatchId` · `ImportDiffId` · `SuccessionId` | `uniqueidentifier` | Sí | Linaje del cambio (MDM-002 D10) |
| `ChangesJson` | `nvarchar(max)` | Sí | Campos antes y después; `ISJSON` |

Solo recibe `INSERT` desde el agregado; como en MDM-001 D6, la garantía es de la aplicación en esta versión.

### 5.10 `mdm_regional`: `Currencies`, `CountrySettings` y sus listas (construidas)

Es otro contexto, con su propio esquema ([D-070](../../DECISIONS.md#decisiones-locales)); se describe aquí porque aún no tiene modelo de datos propio. **Ninguna clave foránea lo une con `mdm_geo`:** el código ISO del país es lo único en común, y el dominio lo comprueba contra los 249 de ISO 3166-1.

| Tabla | Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- | :--- |
| `Currencies` | `Id` | `uniqueidentifier` | No | PK |
| | `Code` · `NumericCode` | `char(3)` BIN2 | No | ISO 4217, cada uno único. `Code` es la clave alterna `AK_Currencies_Code`, a la que apunta la configuración regional |
| | `Name` | `nvarchar(200)` CI_AS | No | — |
| | `MinorUnits` | `tinyint` | No | Decimales, 0 a 4 (`CK_Currencies_MinorUnits`) |
| | `IsActive` · `Version` | `bit` · `bigint` | No | Una moneda inactiva no se ofrece ni se le puede dar a un país, y la que usa un país no se desactiva ([D-108](../../DECISIONS.md#decisiones-locales)) |
| `CountrySettings` | `CountryCode` | `char(2)` BIN2 | No | PK: como mucho una por país. ISO 3166-1 alfa-2 |
| | `FormatLocale` | `varchar(35)` | No | Etiqueta BCP 47; la forma la comprueba el dominio |
| | `MeasurementSystemId` | `tinyint` | No | 1 `metric`, 2 `imperial` (`CK_CountrySettings_MeasurementSystemId`) |
| | `WeekStart` | `tinyint` | No | ISO 8601: 1 lunes, 6 sábado, 7 domingo (`CK_CountrySettings_WeekStart`) |
| | `ClockCycleId` | `tinyint` | No | 1 `h23`, 2 `h12` (`CK_CountrySettings_ClockCycleId`) |
| | `Version` | `bigint` | No | Token del agregado `CountrySettings` |
| `CountrySettingsCurrencies` | `CountryCode`, `CurrencyCode` | `char(2)` BIN2, `char(3)` BIN2 | No | PK; FK a `CountrySettings` y a `Currencies(Code)` |
| | `Position` | `tinyint` | No | 0 es la principal |
| `CountrySettingsTimeZones` | `CountryCode`, `TimeZone` | `char(2)` BIN2, `varchar(64)` BIN2 | No | PK; FK a `CountrySettings`. Nombre de la base IANA, comprobado por el dominio |
| | `Position` | `tinyint` | No | 0 es la que se propone |

- **Son datos de la plataforma** ([D-069](../../DECISIONS.md#decisiones-locales)): no llevan `TenantId` ni filtro por tenant. Los protege la autorización.
- **`Position` no tiene índice único:** reordenar intercambia posiciones y el motor las vería repetidas a medio camino. El orden sin huecos lo garantiza el agregado, que reemplaza la lista entera.
- **Auditoría:** cada cambio deja un asiento en `mdm.AuditEntries` con `CountryCode`, en la misma transacción. `OrganizationId` pasa a admitir nulo y `CK_AuditEntries_Subject` exige exactamente uno de los dos. Los asientos de los códigos tributarios llevan además `SubjectCode`, `ValuesBefore` y `ValuesAfter` (JSON); en los demás, y en los anteriores a [D-135](../../DECISIONS.md#decisiones-locales), son nulos.
- **Carga inicial:** 14 monedas y nueve países con su configuración, insertados una sola vez por la migración con el autor `carga-inicial`. Los valores de cada país están sin confirmar ([G-729](../../GAPS.md)).

### 5.11 `mdm.UnitsOfMeasure` (construida)

Es del contexto de servicios, esquema `mdm`; se describe aquí porque ese contexto aún no tiene modelo de datos y nació con lo multipaís (D-068).

| Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- |
| `Id` | `uniqueidentifier` | No | PK |
| `Code` · `Name` · `Description` | `nvarchar(50)` · `nvarchar(200)` · `nvarchar(500)` | No · No · Sí | `AK_UnitsOfMeasure_Code` |
| `UnEce20Code` | `varchar(3)` | Sí | UN/ECE Rec. 20; nulo si no hay |
| `DimensionId` | `tinyint` | Sí | 1 `mass`, 2 `volume`, 3 `length`, 4 `time`, 5 `count` |
| `MeasurementSystemId` | `tinyint` | Sí | 1 `metric`, 2 `imperial`; nulo si no es de ninguno |
| `ReferenceUnEce20Code` · `Factor` | `varchar(3)` · `decimal(28,15)` | Sí | Van juntos o no van (`CK_UnitsOfMeasure_Conversion`). La referencia la fija la magnitud: `KGM`, `MTQ`, `MTR` o `SEC`; `count` no se convierte ([D-109](../../DECISIONS.md#decisiones-locales)). Decimal exacto, mayor que cero; la API lo publica como texto |
| `IsActive` · `Version` | `bit` · `bigint` | No | — |
| `CreatedAt` · `CreatedBy` · `UpdatedAt` · `UpdatedBy` | Como las demás | **Sí** | Nulos en la carga inicial: el contrato pide no inventar la auditoría |

**`mdm.UnitOfMeasureTaxCodes`** guarda el código de la unidad en el catálogo tributario de cada país, uno por país ([D-097](../../DECISIONS.md#decisiones-locales)). Sin fila, la unidad no tiene código en ese país o no se verificó.

| Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- |
| `UnitId` · `CountryCode` | `uniqueidentifier` · `char(2)` | No | PK; `UnitId` → `mdm.UnitsOfMeasure`. El país es su código ISO, sin clave foránea a Geografía |
| `Code` | `varchar(10)` | No | En Perú, catálogo 03 de SUNAT |

**`mdm.ServiceCategories`** guarda las categorías de servicio, también del contexto de servicios y de la plataforma ([D-110](../../DECISIONS.md#decisiones-locales)). `AK_ServiceCategories_Code` impide repetir el código, y es la clave que nombran los servicios.

| Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- |
| `Id` | `uniqueidentifier` | No | PK |
| `Code` · `Name` · `Description` | `nvarchar(50)` · `nvarchar(200)` · `nvarchar(500)` | No · No · Sí | El código no cambia; la descripción se lee, no se edita |
| `IsActive` · `Version` | `bit` · `bigint` | No | — |
| `CreatedAt` · `CreatedBy` · `UpdatedAt` · `UpdatedBy` | Como las demás | **Sí** | Nulos en la carga inicial |

**`mdm.Services`** guarda los servicios de cada tenant ([D-111](../../DECISIONS.md#decisiones-locales)). Contrato: [API-MDM-004](./openapi-servicios-mdm-004.yaml).

| Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- |
| `Id` · `TenantId` | `uniqueidentifier` | No | PK y tenant; toda lectura filtra por tenant. `AK_Services_TenantId_Id` es la clave que nombran sus partes |
| `Code` · `Name` | `varchar(20)` · `nvarchar(200)` | No | `UX_Services_TenantId_Code`, también con los terminales |
| `InvoiceDescription` | `nvarchar(250)` | Sí | La que va en el comprobante |
| `CategoryCode` · `UnitOfMeasureCode` | `nvarchar(50)` | No | FK al código de su catálogo |
| `AdditionalDataProfileCode` | `varchar(50)` | Sí | FK a `AdditionalDataProfiles` |
| `IsIntegratedLogisticsService` | `bit` | No | — |
| `ValidFrom` · `ValidTo` | `date` | Sí | `CK_Services_Validity`: el fin no es anterior al inicio |
| `StatusId` | `tinyint` | No | 1 a 5: `Draft`, `Active`, `Blocked`, `Discontinued` y `Discarded` |
| `ActivationPendingBy` · `ActivationPendingAt` · `ActivationPendingComment` | `nvarchar(100)` · `datetimeoffset(3)` · `nvarchar(500)` | Sí | La solicitud de activación; solo en un borrador |
| `FirstActivatedAt` · `ActivatedBy` · `ActivationRequestedBy` | `datetimeoffset(3)` · `nvarchar(100)` · `nvarchar(100)` | Sí | La primera activación. `CK_Services_FirstActivation` exige que quien aprueba sea distinto de quien pide |
| `Version` y auditoría | Como las demás | No | — |

**Partes del servicio.** Todas llevan `TenantId` en su clave foránea, así que ninguna puede colgar del servicio de otro tenant. Se borran de forma explícita, sin cascada.

| Tabla | Clave | Guarda |
| :--- | :--- | :--- |
| `ServiceUsages` | `ServiceId`, `KindId` | Un uso de venta (1) y otro de compra (2), como mucho. `StatusId`: 1 abierto, 2 bloqueado. El rol exigido al proveedor solo cabe en la compra. `EverActivated` impide retirar un uso ya publicado |
| `ServiceTaxTreatments` | `Id` | La afectación, la detracción y la vigencia de un uso en un país. Los códigos tienen que ser de ese país (FK con `CountryCode`). Que dos no se solapen lo garantiza el agregado |
| `ServiceHistory` | `ServiceId`, `Version` | Un asiento por evento, que solo se añade. La versión es la del servicio, y por eso dos cambios simultáneos chocan aquí o en `Services` |

**Catálogos de la plataforma que usa.** La carga inicial los inserta sin auditoría. El tenant interno mantiene los tributarios por la API ([D-119](../../DECISIONS.md#decisiones-locales)); `AdditionalDataProfiles` aún no tiene escritura.

| Tabla | Clave | Guarda |
| :--- | :--- | :--- |
| `TaxAffectationTypes` · `DetractionCodes` | `Code` | `CountryCode`, `OfficialCode` (único por país), nombre, estado, `Seeded`, la primera activación, `Version` y auditoría. Ni `Code` ni `OfficialCode` cambian ni se reutilizan. `Seeded` dice que vino de la carga inicial; ninguna escritura lo cambia. `VerifiedAt`, `VerifiedBy` y `VerifiedVersion` (las tres o ninguna, `CK_…_Verification`): quién contrastó sus valores con la fuente oficial, cuándo y en qué versión; la marca vale solo si `VerifiedVersion` es la `Version` actual ([D-135](../../DECISIONS.md#decisiones-locales)). Sin `Id`: la auditoría los nombra con uno derivado del catálogo y del código, y desde D-135 guarda además el código |
| `DetractionRates` | `DetractionCode`, `ValidFrom` | `RatePercent` `decimal(5,2)`, de 0 a 100. Solo se cargan las tasas con fecha citada. Que dos tramos no se solapen lo garantiza el agregado, no la base. Editar reemplaza los tramos, también los vencidos; los anteriores quedan en el asiento de auditoría ([D-135](../../DECISIONS.md#decisiones-locales)) |
| `AdditionalDataProfiles` | `Code` | Nombre, descripción y estado |

### 5.12 `mdm.Locations`, `LocationIdentifiers` y `LocationTypes` (construidas)

Son del tenant, no de Geografía ([ADR-MDM-003](../../reference/architecture/adrs/MDM-003-la-ubicacion-es-un-maestro-del-tenant.es.md)). Se describen aquí porque su único vínculo de catálogo es el lugar. Contrato: [API-MDM-007](./openapi-ubicaciones-mdm-007.yaml).

**`Locations`**

| Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- |
| `Id` · `TenantId` | `uniqueidentifier` | No | PK y tenant; toda lectura filtra por tenant |
| `Code` · `Name` | `nvarchar(100)` · `nvarchar(200)` | No | `UX_Locations_TenantId_Code`, también con las desactivadas |
| `TypeCode` | `varchar(50)` | No | FK a `LocationTypes` |
| `CountryCode` | `char(2)` | No | No cambia |
| `GeoPlaceId` | `uniqueidentifier` | Sí | FK a `mdm_geo.GeoPlaces` |
| `ParentLocationId` | `uniqueidentifier` | Sí | FK a `Locations`; `CK_Locations_Parent` impide el ciclo directo, la aplicación los demás |
| `AddressLine1` · `AddressLine2` · `LocalityText` · `AdministrativeAreaText` · `PostalCode` · `AddressReference` | `nvarchar` | Sí | `LocalityText` y `AdministrativeAreaText` solo sin lugar (`CK_Locations_AddressText`) |
| `Latitude` · `Longitude` · `ElevationMeters` | `decimal(9,7)` · `decimal(10,7)` · `decimal(6,2)` | Sí | WGS 84. El punto va completo o no va (`CK_Locations_Point`) |
| `PointPrecisionId` · `PointSourceId` · `PointCapturedAt` | `tinyint` · `tinyint` · `datetimeoffset(3)` | Sí | Parte del punto |
| `PointSourceCode` | `varchar(20)` | Sí | FK a `SourceLicenses(Code)`. Lo lleva un punto geocodificado, siempre, y ningún otro (`CK_Locations_Point`) |
| `ValidFrom` · `ValidTo` | `date` | No · Sí | `CK_Locations_Validity` |
| `StatusId` · `Version` | `tinyint` · `bigint` | No | 1 activa, 2 desactivada |

`CK_Locations_Position` exige al menos uno de lugar, dirección o punto. Al cambiar la dirección, `mdm-api` vacía las columnas de un punto geocodificado para la anterior ([D-112](../../DECISIONS.md#decisiones-locales)).

**`LocationIdentifiers`**: `Scheme`, `Value`, `ExternalSystemId` (solo y siempre con `ERP`), `ValidFrom` y `ValidTo`. El sistema es una fila de `mdm.ExternalSystems` del mismo tenant ([D-106](../../DECISIONS.md#decisiones-locales)); no hay clave foránea, porque se guardaron códigos antes de que existiera ese catálogo. `UX_LocationIdentifiers_TenantId_Key` cubre los que no tienen fin; el solape entre vigencias con fin lo comprueba la aplicación.

**`LocationTypes`**: catálogo de la plataforma, con `OFFICE`, `WAREHOUSE`, `PLANT`, `CONTAINER_YARD`, `FUEL_STATION` y `SITE` de carga inicial.

**`Establishments`** gana `LocationId` (FK). `CK_Establishments_Location`: o la ubicación o la dirección propia, nunca las dos. Por eso `AddressLine1` y `AddressCountryCode` admiten nulo.

También gana `PlacedAt` (`datetimeoffset(3)`, nulo) con la migración `FechaDelLugarDeLaSede`: cuándo se le puso su `GeoPlaceId`. Nulo si no tiene lugar o si se guardó antes de existir la columna; en ese caso la sede cuenta como afectada por una sucesión ([D-122](../../DECISIONS.md#decisiones-locales)). Sin `CHECK`, para que la versión anterior de `mdm-api` pueda seguir escribiendo durante un despliegue gradual.

**`Locations`** gana la misma columna con la migración `FechaDelLugarDeLaUbicacion` ([D-125](../../DECISIONS.md#decisiones-locales)). Si es nula, vale `CreatedAt`.

### 5.13 `mdm.OutboxMessages` (construida)

Mensajes por publicar en Kafka (contratos de [lugares y ubicaciones](./asyncapi-ubicaciones-mdm-008.yaml) y de [servicios](./asyncapi-servicios-mdm-001.yaml)). Se escriben en la misma transacción que el lugar, la ubicación o el servicio.

| Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- |
| `Position` | `bigint identity` | No | PK; orden de publicación |
| `EventId` | `uniqueidentifier` | No | `ce_id` |
| `Stream` · `Type` · `Key` | `varchar(20)` · `varchar(100)` · `varchar(50)` | No | Topic lógico, `ce_type` y clave Kafka |
| `TenantId` | `uniqueidentifier` | Sí | Nulo en un lugar, que es de la plataforma |
| `Payload` | `nvarchar(max)` | Sí | Estado completo en JSON; nulo en un borrado |
| `OccurredAt` · `PublishedAt` | `datetimeoffset(3)` | No · Sí | Sin `PublishedAt`, pendiente (`IX_OutboxMessages_Pending`). Lo publicado se borra a los siete días |
| `Attempts` · `LastError` | `int` · `nvarchar(500)` | No · Sí | — |

### 5.14 `mdm.BusinessUnits`, `PartyRelationships` y sus tablas (construidas)

Unidades de negocio de las empresas del grupo y relaciones entre socios ([D-114](../../DECISIONS.md#decisiones-locales)). Son del maestro de partes ([DOM-MDM-002](./modelo-dominio-organizacion-erp-mdm-002.es.md)); contrato: [API-MDM-002](./openapi-party-mdm-002.yaml). Las crea la migración `UnidadesDeNegocioYRelaciones`. Donde aparece `TenantId`, las claves foráneas al socio, a la asignación y al sistema lo incluyen: ninguna fila puede nombrar las de otro tenant. Nada se borra al terminar; el borrado de los datos de un tenant es explícito, sin cascada.

**Catálogos de la plataforma.** Los dos llevan `Version` y auditoría, y su clave es `Code` (`varchar(50)`).

| Tabla | Clave | Guarda |
| :--- | :--- | :--- |
| `BusinessUnits` | `Code` | Nombre, descripción y estado. Carga inicial: `DEPOT`, `EMPTY_CONTAINERS` y `TRANSPORT` |
| `RelationshipKinds` | `Code` | Nombre, la etiqueta de cada extremo, si cada extremo exige rol y estado. Carga inicial: `PARENT_OF`, `GROUP_MEMBER_OF` y `AGENT_OF` |
| `RelationshipKindRoleTypes` | `KindCode`, `EndId`, `RoleTypeCode` | Un rol admitido en un extremo: 1 origen, 2 destino. Sin filas en un extremo, vale cualquier socio |

**`PartyBusinessUnits`**: una unidad asignada a una empresa. Es parte del agregado `Party` y no tiene versión propia.

| Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- |
| `Id` · `TenantId` · `PartyId` | `uniqueidentifier` | No | PK, tenant y empresa |
| `PartyRoleId` | `uniqueidentifier` | No | FK al rol que la habilita |
| `BusinessUnitCode` | `varchar(50)` | No | FK a `BusinessUnits`. `UX_PartyBusinessUnits_PartyId_Unit_ValidFrom`: dos de la misma unidad no empiezan el mismo día |
| `ValidFrom` · `ValidTo` | `date` | No · Sí | `CK_PartyBusinessUnits_Validity`: el fin no es anterior al inicio, salvo la que se termina antes de empezar, que acaba el día previo |
| `StatusId` | `tinyint` | No | 1 activa, 2 terminada |
| `EndedAt` · `EndedBy` | `datetimeoffset(3)` · `nvarchar(100)` | Sí | `CK_PartyBusinessUnits_Closure`: solo y siempre en una terminada, que además tiene fin |
| `Observations` y auditoría | `nvarchar(500)` | Sí | — |

**`PartyBusinessUnitSystems`**: un sistema que usa la asignación, con su instancia (`InstanceCode`, opcional) y las fechas `AddedOn` y `RemovedOn`. Quitarlo pone `RemovedOn`. `UX_PartyBusinessUnitSystems_InUse`: un sistema está en uso una sola vez por asignación.

**`PartyRelationships`**: una relación entre dos socios del mismo tenant.

| Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- |
| `Id` · `TenantId` | `uniqueidentifier` | No | PK y tenant |
| `FromPartyId` · `ToPartyId` | `uniqueidentifier` | No | FK a `Parties`. `CK_PartyRelationships_Ends`: son distintos |
| `KindCode` | `varchar(50)` | No | FK a `RelationshipKinds` |
| `ValidFrom` · `ValidTo` | `date` | No · Sí | El fin no es anterior al inicio, y una terminada lo tiene |
| `StatusId` | `tinyint` | No | 1 activa, 2 terminada |
| `Version` y auditoría | Como las demás | No | — |

Que dos asignaciones o dos relaciones iguales no se solapen, que no haya ciclos y que cada extremo tenga el rol admitido lo garantiza el dominio, no la base.

### 5.15 `mdm.FillingSites`, `FillingZones` y `FillingSiteKinds` (construidas)

Lugares donde se llenan contenedores dentro de una sede, con sus zonas ([D-118](../../DECISIONS.md#decisiones-locales)). Son parte del agregado `Party` y no tienen versión propia; contrato: [API-MDM-002](./openapi-party-mdm-002.yaml). Las crea la migración `LugaresDeLlenado`. Las claves foráneas a datos del tenant incluyen `TenantId`.

**`FillingSiteKinds`**: catálogo de la plataforma, con clave `Code` (`varchar(50)`), nombre, estado, `Version` y auditoría. Carga inicial: `FIELD` (Fundo), `OTHER` (Otro), `PACKING_PLANT` (Planta de empaque) y `WAREHOUSE` (Almacén), con los nombres confirmados ([D-136](../../DECISIONS.md#decisiones-locales)).

**`FillingSites`**:

| Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- |
| `Id` · `TenantId` · `PartyId` | `uniqueidentifier` | No | PK, tenant y socio |
| `EstablishmentId` | `uniqueidentifier` | No | FK a una sede del mismo socio |
| `Code` · `Name` | `nvarchar(100)` · `nvarchar(200)` | No | `UX_FillingSites_PartyId_Code`: el código no se repite en el socio, tampoco el de uno cerrado |
| `KindCode` | `varchar(50)` | No | FK a `FillingSiteKinds` |
| `StatusId` | `tinyint` | No | 1 activo, 2 inactivo, 3 cerrado |
| `Latitude` · `Longitude` · `GeofenceRadiusMeters` | `decimal(9,6)` · `decimal(9,6)` · `int` | Sí | `CK_FillingSites_Point`: los dos ejes juntos y en rango; el radio, de 10 a 5000 m y solo con ellos |
| `LocationId` | `uniqueidentifier` | Sí | FK a `Locations`: el sitio registrado donde está |
| `MaxSimultaneousContainers` | `tinyint` | Sí | De 1 a 99 |
| `AcceptsReefer` · `AcceptsDangerousGoods` | `bit` | No | Los IMO admitidos aún no se guardan ([G-801](../../GAPS.md)) |
| `AccessReference` · `ScheduleNotes` · `Observations` | `nvarchar(300)` · `(500)` · `(1000)` | Sí | — |
| `ValidFrom` · `ValidTo` | `date` | No · Sí | El fin no es anterior al inicio |
| `ClosedAt` · `ClosedBy` | `datetimeoffset(3)` · `nvarchar(100)` | Sí | `CK_FillingSites_Closure`: solo y siempre en uno cerrado |
| Auditoría | Como las demás | — | — |

**`FillingZones`**: una parte del lugar, como un andén, con código, nombre, capacidad, observaciones y estado (1 activa, 2 inactiva). `UX_FillingZones_FillingSiteId_Code`: el código no se repite en el lugar. Que una zona activa no supere la capacidad del lugar lo garantiza el dominio, no la base.

### 5.16 `mdm.ExternalReferences` (construida)

El código con que otro sistema conoce un objeto de MDM ([D-118](../../DECISIONS.md#decisiones-locales)). Es un agregado propio: vincular o desvincular no cambia la versión del socio ni del servicio. Contratos: [API-MDM-002](./openapi-party-mdm-002.yaml) y [API-MDM-004](./openapi-servicios-mdm-004.yaml). La crea la migración `ReferenciasExternas`. Todas sus claves foráneas incluyen `TenantId`.

- **Objeto:** una columna por clase (`PartyId`, `EstablishmentId`, `PartyRoleId`, `ServiceId`), con su clave foránea, y un `CHECK` que exige las que corresponden al tipo de objeto.
- **Sistema, instancia y tipo de objeto:** claves foráneas al catálogo del tenant. La instancia puede ser nula.
- **Clave única por tenant:** sistema, tipo de objeto, clave externa e instancia, con comparación binaria (`UX_ExternalReferences_TenantId_Key`). No filtra por estado: el código de una referencia desvinculada sigue ocupado.
- **`Version` y auditoría:** como las demás raíces de agregado.

### 5.17 `mdm.ServiceUsageAssignments` (construida)

Con qué empresa del grupo y cuál de sus unidades de negocio se usa la venta o la compra de un servicio ([D-120](../../DECISIONS.md#decisiones-locales)). Es parte del agregado `Service` y no tiene versión propia: escribirla sube la del servicio. Contrato: [API-MDM-004](./openapi-servicios-mdm-004.yaml), S-25 a S-28. La crea la migración `AsociacionesDeServicios`.

| Columna | Tipo | Nulo | Regla |
| :--- | :--- | :--- | :--- |
| `Id` · `TenantId` | `uniqueidentifier` | No | PK y tenant |
| `ServiceId` · `KindId` | `uniqueidentifier` · `tinyint` | No | FK al uso, con `TenantId` |
| `PartyId` | `uniqueidentifier` | No | FK a `Parties`, con `TenantId` |
| `BusinessUnitCode` | `varchar(50)` | No | FK a `BusinessUnits` |
| `StatusId` | `tinyint` | No | 1 activa, 2 terminada |
| `ValidFrom` · `ValidTo` | `date` | No · Sí | El fin no es anterior al inicio, salvo el día previo en una anulada (`CK_ServiceUsageAssignments_Validity`) |
| `EndedAt` · `EndedBy` · `EndReason` | `datetimeoffset(3)` · `nvarchar(100)` · `nvarchar(500)` | Sí | Solo en una terminada, que siempre dice cuándo y quién (`CK_ServiceUsageAssignments_Closure`) |
| `CreatedAt` · `CreatedBy` | Como las demás | No | — |

Que dos asociaciones de la misma empresa y unidad no se pisen en un uso, y que la empresa tenga asignada la unidad al empezar, lo garantiza el dominio, no la base.

**`ServiceUsages`** gana `Id` (`uniqueidentifier`, `UX_ServiceUsages_Id`) con la migración `EventoDeServicios`: es como `mdm.service.state` nombra el uso. Dentro de MDM lo identifican su servicio y su clase.

## 6. Índices

Las PK son `PK_<Tabla>`, agrupadas sobre el `Guid` como acepta MDM-001 D3 a esta escala, salvo `GeoPlaces`, `OfficialCodes`, `GeoPlaceNames` e `ImportDiffs`, que superan las 10 000 filas con UN/LOCODE: ahí la PK es **no agrupada** y el índice agrupado va sobre la ruta de lectura (concepto no portable, §7). **Construido hoy:** todas las PK son agrupadas, porque con Perú y Chile hay 2 522 lugares; se cambia al cargar UN/LOCODE. `IX_GeoPlaces_ParentId_Status` no se creó: `UX_GeoPlaces_ParentId_PathSegment` ya empieza por el padre. Todo choque con un `UX_` lo traduce la infraestructura (errores 2601 y 2627) al `code` del contrato.

### 6.1 Únicos

| Índice | Columnas | Filtro | Regla y `code` |
| :--- | :--- | :--- | :--- |
| `UX_OfficialCodes_SchemeId_Value` | `SchemeId`, `Value` | **Ninguno** | Un código pertenece a un lugar para siempre (RN-GEO-01): `geo.code.duplicate` |
| `UX_OfficialCodes_GeoPlaceId_SchemeId_Open` | `GeoPlaceId`, `SchemeId` | `WHERE ValidTo IS NULL` | Un código abierto por esquema y lugar: `geo.code.current_exists` |
| `UX_GeoPlaces_Path` | `Path` | — | Ruta única; es además el índice **agrupado** de `GeoPlaces` |
| `UX_GeoPlaces_ParentId_PathSegment` | `ParentId`, `PathSegment` | `WHERE ParentId IS NOT NULL` | Segmento único entre hermanos |
| `UX_Countries_Alpha2` · `UX_Countries_Alpha3` · `UX_Countries_NumericCode` | El código | — | — |
| `AK_Currencies_Code` · `UX_Currencies_NumericCode` | El código | — | — |
| `PK_CountrySettings` | `CountryCode` | — | Dos primeras declaraciones a la vez: `precondition.failed` (412) |
| `UX_CountryTerritorialLevels_CountryId_LevelOrder` | `CountryId`, `LevelOrder` | — | `geo.country.level_order_invalid` |
| `UX_CountryTerritorialLevels_CountryId_AddressLevel` | `CountryId` | `WHERE IsAddressLevel = 1` | Un nivel de dirección por país |
| `UX_GeoPlaceNames_GeoPlaceId_Language_Official_Open` | `GeoPlaceId`, `LanguageCode` | `WHERE KindId = 1 AND ValidTo IS NULL` | Un nombre oficial vigente por idioma |
| `UX_GeoPlaceNames_Place_Lang_Kind_Name_Open` | `GeoPlaceId`, `LanguageCode`, `KindId`, `NormalizedName` | `WHERE ValidTo IS NULL` | `geo.name.duplicate` |
| `UX_CodeSchemes_Code` | `Code` | — | `geo.scheme.code_duplicate` |
| `UX_CodeCorrespondences_Ends_Open` | `FromSchemeId`, `FromValue`, `ToSchemeId`, `ToValue` | `WHERE ValidTo IS NULL` | `geo.correspondence.duplicate` |
| `UX_SuccessionParticipants_Succession_Place_Role` | `SuccessionId`, `GeoPlaceId`, `Role` | — | `geo.succession.participants_invalid` |
| `UX_PostalZones_Country_Code_Open` | `CountryPlaceId`, `Code` | `WHERE ValidTo IS NULL` | `geo.postal_zone.code_duplicate` |
| `UX_ImportBatches_Source_Sha256_Open` | `SourceLicenseId`, `FileSha256` | `WHERE StatusId` no es 4, 7, 8 ni 9 | `geo.import.duplicate_file`: dos lotes sin terminar no llevan el mismo archivo. Si uno ya se aplicó, decide la subida ([D-126](../../DECISIONS.md#decisiones-locales)) |
| `AK_SourceLicenses_Code` | `Code` | — | `geo.source.code_duplicate` |

Los únicos filtrados usan «abierto» (`ValidTo IS NULL`) y no «vigente hoy»: SQL Server no admite en el filtro funciones no deterministas como la fecha actual. Vencer con fecha futura cierra el código para la unicidad desde ese momento; la aplicación comprueba que la vigencia del nuevo no se solape.

### 6.2 Lectura

| Índice | Columnas (y `INCLUDE`) | Ruta del contrato |
| :--- | :--- | :--- |
| `IX_GeoPlaceNames_NormalizedName` (agrupado de la tabla: `NormalizedName`, `Id`) | `NormalizedName` `INCLUDE (GeoPlaceId, LanguageCode, Kind, ValidFrom, ValidTo)` | PL-01 `name` por prefijo (`LIKE 'ACO%'`), «Cuzco» → «Cusco» |
| `IX_GeoPlaces_NormalizedName` | `NormalizedName` `INCLUDE (Status, CountryPlaceId, PlaceType)` | Orden por nombre en PL-01 |
| `IX_GeoPlaces_ParentId_Status` | `ParentId`, `Status` `INCLUDE (NormalizedName, LevelOrder)` | PL-01 `parentId`, `childCount`, `geo.place.has_children` |
| `IX_GeoPlaces_Country_Type_Level_Status` | `CountryPlaceId`, `PlaceType`, `LevelOrder`, `Status` | PL-01 `countryCode` + `type` + `level`; `usableForAddresses`; `geo.country.level_in_use` |
| `IX_GeoPlaces_TradeLocations` | `CountryPlaceId`, `UneceStatus` `WHERE PlaceType = 4` | TL-01 |
| `IX_OfficialCodes_Value` | `Value` `INCLUDE (SchemeId, GeoPlaceId, ValidTo)` | PL-02 sin `scheme` (`geo.code.ambiguous`) |
| `IX_OfficialCodes_GeoPlaceId` (agrupado de la tabla: `GeoPlaceId`, `Id`) | — | CD-01 y vista `full` |
| `IX_GeoPlaceNames_GeoPlaceId` | `GeoPlaceId` | PL-06 y vista `full` |
| `IX_CodeCorrespondences_To` | `ToSchemeId`, `ToValue` | CR-01 por el extremo destino |
| `IX_SuccessionParticipants_GeoPlaceId` | `GeoPlaceId` `INCLUDE (SuccessionId, Role)` | `geo.succession.pending_review`, PL-11 |
| `IX_Successions_Status_EffectiveOn` | `Status`, `EffectiveOn` | SU-01 |
| `IX_SuccessionAddressReviews_Succession_Status` | `SuccessionId`, `ReviewStatus` | SU-06 |
| `IX_PostalZonePlaces_GeoPlaceId` | `GeoPlaceId` | PZ-01 `placeId` |
| `IX_ImportDiffs_Batch_Kind_Decision` (agrupado de la tabla: `ImportBatchId`, `Id`) | `ImportBatchId`, `DiffKind`, `RequiresDecision`, `Decision` | IM-04; `geo.import.not_reviewed` |
| `IX_GeoPlaceHistoryEntries_Place_OccurredAt` | `GeoPlaceId`, `OccurredAt` | PL-11 |
| `IX_CountrySettingsCurrencies_CurrencyCode` | `CurrencyCode` | Países que usan una moneda |
| `IX_AuditEntries_CountryCode_OccurredAt` (en `mdm.AuditEntries`) | `CountryCode`, `OccurredAt` `WHERE CountryCode IS NOT NULL` | Historia de la configuración de un país |
| `SIX_GeoPlaces_Point` | Espacial sobre `Point` | Proximidad, **etapa posterior**; se crea cuando exista esa consulta (§7) |

**Prefijo de ruta.** `UX_GeoPlaces_Path` en BIN2 resuelve `WHERE Path LIKE 'PE/15/%'` con una búsqueda por rango; el parámetro se escapa (`%`, `_`, `[`) en la aplicación. **Búsqueda `contains`.** `LIKE '%ACO%'` no usa índice: el contrato la exige acotada por país o padre (`validation.search_too_broad`), lo que limita el recorrido a unos 2 100 lugares peruanos o a los UN/LOCODE de un país. El rendimiento sobre el catálogo completo está sin medir ([G-626](../../GAPS.md)).

## 7. Conceptos no portables

ADR-0229 §3.5 (`Aceptado`) exige declarar en un ADR local qué garantiza cada concepto no portable. Los de este modelo:

| Concepto | Uso aquí | Garantía que se da | ADR local que lo declara |
| :--- | :--- | :--- | :--- |
| **Tipo `geography` e índice espacial** | `GeoPlaces.Point` (SRID 4326) y `SIX_GeoPlaces_Point` (MDM-002 D9; ADR-0266 D8) | La verdad portable son `Latitude` y `Longitude` en `decimal(9,6)`; `Point` es una copia que la aplicación escribe en la misma transacción para servir la proximidad de la etapa posterior. Ninguna regla de negocio de la primera etapa lo lee | **Ninguno.** MDM-002 D9 lo anuncia pero está en `Borrador` y MDM-001 no lo cubre: [G-624](../../GAPS.md) |
| Fecha con zona | `datetimeoffset(3)` en UTC en todos los instantes | Como MDM-001 D2 | [ADR-MDM-001](../../reference/architecture/adrs/MDM-001-nomenclatura-y-conceptos-no-portables-de-mdm.es.md) D2 (`Borrador`) |
| Bloqueo optimista | `Version bigint` incrementado por la aplicación; no `rowversion` | Como MDM-001 D4; es también la `sequence` del evento | ADR-MDM-001 D4 (`Borrador`) |
| Estrategia de índice primario | PK no agrupada y agrupado sobre la ruta de lectura en cuatro tablas (§6) | Decisión exclusiva de SQL Server | ADR-MDM-001 D3 la cubre solo para PK agrupada: [G-624](../../GAPS.md) |
| Documento JSON | `ImportDiffs.PayloadJson`, `GeoPlaceHistoryEntries.ChangesJson`, `SuccessionAddressReviews.CandidatePlaceIds` con `ISJSON` | Se almacena y valida; **no** se consulta por su contenido (ADR-0229, Anexo A: no equivalente en capacidad) | [G-624](../../GAPS.md) |
| Intercalación binaria `Latin1_General_100_BIN2` | Códigos, rutas y nombres normalizados | La normalización la hace la aplicación; la base compara bytes | MDM-001 D1 declara solo `CI_AS`: [G-624](../../GAPS.md) |

## 8. Volúmenes orientativos

Estimaciones del [análisis de fuentes](../01-concepcion/fuentes/analisis-geografia-mdm.es.md) §6, **no requisitos** (RNF-GEO-05). **Cargado al 2026-12-25:** 2 522 lugares, 9 países, 2 095 divisiones del Perú (25, 196 y 1 874) y 418 de Chile (16, 56 y 346), con 2 540 códigos. «Primera carga» es el núcleo que la suite usa (países, Perú completo y los UN/LOCODE de los destinos que opera Organización, P-GEO-03); «techo» es con UN/LOCODE completo.

| Tabla | Primera carga | Techo | Crecimiento |
| :--- | ---: | ---: | :--- |
| `GeoPlaces` | ~2 400 (≈250 países, 25 departamentos, ~196 provincias, ~1 891 distritos, decenas de UN/LOCODE) | ~110 000 (más de 100 000 UN/LOCODE y unas 5 000 subdivisiones ISO 3166-2) | Con cada publicación oficial; escritura rara |
| `Countries` · `CountryTerritorialLevels` | ~250 · ~10 | ~250 · ~800 | Casi nulo |
| `GeoPlaceNames` | ~6 000 | ~250 000 | ×2 a ×3 los lugares |
| `OfficialCodes` | ~8 000 (INEI, RENIEC, SUNAT, ISO por lugar peruano) | ~300 000 | ×2 a ×4 los lugares |
| `CodeSchemes` · `SourceLicenses` | 9 · 9 | Decenas | Casi nulo |
| `CodeCorrespondences` | ~2 000 (RENIEC ↔ INEI, ISO 3166-2 ↔ INEI) | ~10 000 | Con cada divergencia registrada |
| `Successions` · `SuccessionParticipants` | Decenas | Cientos | Con cada ley territorial |
| `SuccessionAddressReviews` | Proporcional a las direcciones del lugar afectado | Miles por sucesión grande | Con cada sucesión |
| `TradeLocationFunctions` | ~100 | ~250 000 | Con UN/LOCODE |
| `PostalZones` · `PostalZonePlaces` | POR VERIFICAR con SERPOST (GeoNames lista ~97 000 entradas postales del Perú) | Igual | Con SERPOST |
| `ImportBatches` | Decenas por año | — | Con cada publicación (UN/LOCODE semestral) |
| `ImportDiffs` | Hasta ~2 000 por lote del Perú | Más de 100 000 por lote de UN/LOCODE completo | Retención por decidir ([G-626](../../GAPS.md)) |
| `GeoPlaceHistoryEntries` | ~1 por lugar en la carga | Cientos de miles | Append-only |

El tamaño total del techo cabe holgadamente en una instancia de SQL Server; lo que pesa es **la latencia de la búsqueda por nombre** para quien registra una dirección y **el volumen de diferencias** que una persona puede revisar, no el almacenamiento.

## 9. Decisiones abiertas

| Tema | Propuesta de este modelo | Gap |
| :--- | :--- | :--- |
| Estado `Inactive`, `Historical` solo por sucesión, `Locality` sin alta, reubicar solo hojas | Columnas y `CK_` ya lo admiten; la regla está en el contrato | [G-621](../../GAPS.md) |
| Nivel de un país sin esquema oficial | Todo nivel exige `CanonicalSchemeId`; si un país no tiene código oficial en un nivel, el responsable registra un esquema (p. ej., `GEONAMES-ID` o uno propio) | [G-621](../../GAPS.md) |
| Re-añadir un código vencido por error al mismo lugar | `UX_OfficialCodes_SchemeId_Value` sin filtro lo impide; se corrige con un nuevo valor o una operación de soporte | [G-621](../../GAPS.md) |
| Conceptos no portables sin ADR local | §7 | [G-624](../../GAPS.md) |
| Medición de índices y retención de `ImportDiffs` | §6, §8 | [G-626](../../GAPS.md) |
| Ubicación del archivo de aterrizaje | `LandingRef` | [G-627](../../GAPS.md) |

## 10. Historial de cambios

| Versión | Fecha | Autor | Cambios |
| :--- | :--- | :--- | :--- |
| 0.1.0 | 2026-10-25 | Agente `organizacion-dev-backend-dotnet` | Versión inicial en `Borrador`: esquema `mdm_geo` con 17 tablas en ocho agregados, ruta materializada por segmento inmutable, unicidad no filtrada de `(esquema, valor)` y únicos filtrados por «abierto», nombre normalizado en BIN2 para buscar sin tildes, `geography` como copia no portable de latitud y longitud, diagrama ER y volúmenes orientativos. Deriva de PRD-MDM-002, ADR-MDM-002 y ADR-0266; sirve a API-MDM-003 |
| 0.2.0 | 2026-12-23 | aarroyo, con Claude Code | Lo multipaís, construido en `mdm-api` ([D-069](../../DECISIONS.md#decisiones-locales)): `Countries` pasa a ser la identidad ISO del país y su política territorial va a `CountryTerritorialSchemas` (§5.2); se añaden `Currencies`, `CountryRegions` y sus dos listas (§5.10) y `mdm.UnitsOfMeasure` (§5.11). La pista de auditoría admite asientos de un país |
| 0.3.0 | 2026-12-23 | aarroyo, con Claude Code | La configuración regional sale de Geografía ([D-070](../../DECISIONS.md#decisiones-locales)): `CountryRegions` y sus listas pasan a `mdm_regional.CountrySettings`, con el código ISO como clave y sin clave foránea a `Countries`; `Currencies` cambia de esquema (§5.10). La auditoría anota el código del país. La migración se rehízo: no estaba desplegada en ningún entorno |
| 0.4.0 | 2026-12-25 | aarroyo, con Claude Code | Construidos los lugares, niveles, nombres y códigos, en lectura y con Perú y Chile ([D-075](../../DECISIONS.md#decisiones-locales)). Las columnas de enumeración llevan el sufijo `Id`, como el resto de la base; `ValidFrom` admite nulo en lugares, nombres y códigos, porque la fuente no lo publica |
| 0.5.0 | 2026-12-25 | aarroyo, con Claude Code | Construido el formato de dirección por país (`AddressFormats`, `AddressFormatFields`), con Perú y Chile, y el vínculo de la dirección con su lugar ([D-075](../../DECISIONS.md#decisiones-locales)) |
| 0.6.0 | 2026-12-25 | aarroyo, con Claude Code | Construidas las ubicaciones del tenant y su vínculo con el establecimiento (§5.12, [D-076](../../DECISIONS.md#decisiones-locales)) |
| 0.7.0 | 2026-12-25 | aarroyo, con Claude Code | Construidos los puertos (§5.1, §5.7), las importaciones con el archivo en la base (§5.8) y el outbox (§5.13), con la migración `PuertosImportacionesYEventos` ([D-077](../../DECISIONS.md#decisiones-locales)) |
| 0.8.0 | 2026-12-26 | aarroyo, con Claude Code | El punto geocodificado guarda su fuente, y la fuente dice si se puede conservar, con la migración `Geocodificacion` ([D-078](../../DECISIONS.md#decisiones-locales)) |
| 0.9.0 | 2026-12-26 | aarroyo, con Claude Code | Construidas las sucesiones (§5.6) y las zonas postales (§5.7), con la migración `SucesionesYZonasPostales` ([D-079](../../DECISIONS.md#decisiones-locales)) |
| 0.10.0 | 2026-12-31 | aarroyo, con Claude Code | El código SUNAT de la unidad de medida pasa a `UnitOfMeasureTaxCodes`, uno por país (§5.11), con la migración `CodigoTributarioPorPais` ([D-097](../../DECISIONS.md#decisiones-locales)) |
| 0.11.0 | 2026-12-31 | aarroyo, con Claude Code | Construidas las unidades de negocio y las relaciones entre socios (§5.14), con la migración `UnidadesDeNegocioYRelaciones` ([D-114](../../DECISIONS.md#decisiones-locales)) |
| 0.12.0 | 2026-12-31 | aarroyo, con Claude Code | Construidos los lugares de llenado de las sedes (§5.15), con la migración `LugaresDeLlenado` ([D-118](../../DECISIONS.md#decisiones-locales)) |
| 0.13.0 | 2026-12-31 | aarroyo, con Claude Code | Construidas las referencias externas de socios y servicios (§5.16), con la migración `ReferenciasExternas` ([D-118](../../DECISIONS.md#decisiones-locales)) |
| 0.14.0 | 2026-12-31 | aarroyo, con Claude Code | Los catálogos tributarios ya se mantienen por la API (§5.11, [D-119](../../DECISIONS.md#decisiones-locales)). Sin migración |
| 0.15.0 | 2026-12-31 | aarroyo, con Claude Code | Construidas las asociaciones de los servicios con empresas y unidades de negocio (§5.17), con la migración `AsociacionesDeServicios` ([D-120](../../DECISIONS.md#decisiones-locales)) |
| 0.16.0 | 2026-12-31 | aarroyo, con Claude Code | El uso de un servicio gana un identificador para `mdm.service.state` y el outbox lleva también los servicios (§5.13, §5.17), con la migración `EventoDeServicios` ([D-120](../../DECISIONS.md#decisiones-locales)) |
| 0.17.0 | 2027-01-01 | aarroyo, con Claude Code | La sede guarda desde cuándo está en su lugar (§5.12), con la migración `FechaDelLugarDeLaSede` ([D-122](../../DECISIONS.md#decisiones-locales)) |
| 0.18.0 | 2027-01-01 | aarroyo, con Claude Code | Un puerto admite los estados UNECE `RR`, `QQ` y `UR`, o ninguno (§5.1), con la migración `EstadosUneceQueFaltaban` ([D-123](../../DECISIONS.md#decisiones-locales)) |
| 0.19.0 | 2027-01-01 | aarroyo, con Claude Code | La ubicación guarda desde cuándo está en su lugar (§5.12), con la migración `FechaDelLugarDeLaUbicacion` ([D-125](../../DECISIONS.md#decisiones-locales)) |
| 0.20.0 | 2027-01-01 | aarroyo, con Claude Code | El índice del archivo de un lote solo vale mientras no termina (§6), con la migración `ArchivosQueSeVuelvenASubir` ([D-126](../../DECISIONS.md#decisiones-locales)) |

---

<p align="center">
  <strong>© Organización S.A.</strong> · RUC 20100412447 · Operador Logístico Aduanero desde 1978
</p>
