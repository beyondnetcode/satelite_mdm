# mdm-api — servicio .NET de MDM

Backend de **MDM** (Sistema de Datos Maestros de la suite) sobre .NET 10 LTS, con Clean Architecture y Minimal APIs. Hoy implementa el núcleo del **socio de negocio (`Party`)** ([D-074](../../../DECISIONS.md#decisiones-locales)), las ubicaciones, la geografía y la configuración regional.

> **Repositorio propio.** MDM es un sistema propio de la suite y desde [D-051](../../../DECISIONS.md#decisiones-locales) vive en su satélite, `satelite_mdm`, conforme a ADR-0099 D2; el alojamiento provisional de [D-027](../../../DECISIONS.md#decisiones-locales) terminó ([G-257](../../../GAPS.md), cerrado). El CRUD de organización y sede (`Tenant` y `Branch`) de [D-031](../../../DECISIONS.md#decisiones-locales) se retiró el 2026-12-30 ([D-095](../../../DECISIONS.md#decisiones-locales)).

## Estado

- **Base común:** concurrencia optimista con `ETag` e `If-Match`, errores como Problem Details con `code`, autenticación por portador RS256 contra el JWKS de UMS y persistencia en SQL Server con EF Core (esquema `mdm`).
- **Socios de negocio (2026-12-25):** 28 operaciones de [API-MDM-002](../../../docs/02-diseno/openapi-party-mdm-002.yaml) bajo `/api/v1/parties` y `/api/v1/catalogs`: alta, identificadores, roles por empresa del grupo, clasificación, sedes con propósito y catálogos en lectura. Migración `SociosDeNegocio`, probada con SQL Server en contenedor. Lo que falta está en [G-741](../../../GAPS.md).
- **Empresa del tenant (2026-12-29):** P-32 a P-34 de [API-MDM-002](../../../docs/02-diseno/openapi-party-mdm-002.yaml) en `/api/v1/tenant-company`: consultar, declarar o cambiar, y quitar el socio de negocio que es la propia empresa del tenant. Es opcional y de uno a uno; exige una organización del mismo tenant con el rol `INTERNAL_COMPANY` vigente ([D-080](../../../DECISIONS.md#decisiones-locales)). Migración `EmpresaDelTenant`. Se elige en la ficha del propio tenant, en «Inquilinos». Pendientes en [G-769](../../../GAPS.md).
- **Tenants de la suite (2026-12-29):** P-35 y P-36 de [API-MDM-002](../../../docs/02-diseno/openapi-party-mdm-002.yaml) en `/api/v1/suite-tenants`, en solo lectura sobre `mdm.tenant`, la copia que llega de SSM. Un tenant interno los ve todos; los demás, solo el suyo. Piden el permiso `mdm_ver_inquilinos.view` de UMS ([D-082](../../../DECISIONS.md#decisiones-locales)).
- **Lugares de Geografía (2026-12-25):** seis lecturas de [API-MDM-003](../../../docs/02-diseno/openapi-geografia-mdm-003.yaml) bajo `/api/v1/geo`: niveles de un país (CO-05), búsqueda (PL-01), lugar por código (PL-02), ficha (PL-04), nombres (PL-06) y códigos (CD-01). La migración `LugaresDeGeografia` carga nueve países y las divisiones completas del Perú y de Chile desde `Mdm.Infrastructure.Migrations.SqlServer/Data/`. Para añadir un país basta su archivo y su escalera en `GeographySeed.cs`, en una migración nueva. Límites en [G-746](../../../GAPS.md) y [G-747](../../../GAPS.md).
- **Ubicaciones (2026-12-25):** once operaciones de [API-MDM-007](../../../docs/02-diseno/openapi-ubicaciones-mdm-007.yaml) bajo `/api/v1/locations` y `/api/v1/catalogs/location-types`: un sitio con dirección, punto e identificadores que se registra una vez y usan los establecimientos de varios socios ([D-076](../../../DECISIONS.md#decisiones-locales)). También se sirve SC-01, `/api/v1/geo/code-schemes`: qué codificaciones hay y cuál es la principal. Faltan las áreas.
- **Geocodificación (2026-12-26):** LO-12, `POST /api/v1/locations/point-proposals`, propone puntos para una dirección con Amazon Location y no guarda nada ([ADR-MDM-004](../../../reference/architecture/adrs/MDM-004-geocodificacion-con-amazon-location.es.md)). Está apagada (503 `geocoding.not_configured`) hasta definir en el entorno `Geocoding__Amazon__Region` (por ejemplo `sa-east-1`) y `Geocoding__Amazon__ApiKey`. La clave es un secreto: créala solo con permiso para `geo-places:Geocode` y no la escribas en el repositorio. Cada consulta se paga.
- **Sucesiones, zonas postales y nombres (2026-12-26):** SU-01 a SU-08, PZ-01 a PZ-05, PL-05, PL-07 y PL-08 de [API-MDM-003](../../../docs/02-diseno/openapi-geografia-mdm-003.yaml). Una fusión de distritos lista las direcciones afectadas y no cambia ninguna ([D-079](../../../DECISIONS.md#decisiones-locales)).
- **Puertos, importación y eventos (2026-12-25):** puertos UN/LOCODE en lectura (TL-01, TL-03, TL-07) e importación con revisión (IM-01 a IM-07) de [API-MDM-003](../../../docs/02-diseno/openapi-geografia-mdm-003.yaml); cada cambio de un lugar o de una ubicación sale a Kafka por un outbox ([contrato](../../../docs/02-diseno/asyncapi-ubicaciones-mdm-008.yaml), [D-077](../../../DECISIONS.md#decisiones-locales)). Migración `PuertosImportacionesYEventos`, que no trae puertos: se cargan subiendo el archivo de UNECE. Pendientes en [G-757](../../../GAPS.md) a [G-763](../../../GAPS.md).
- **Lugares y países a mano (2026-12-31):** PL-03 registra divisiones y localidades, CO-02 países, PL-12 mueve una división cargada bajo otro padre, CD-02 agrega un código y SL-01 lista las fuentes. Una división exige que el país tenga su escalera declarada, y aquí aún no se puede declarar: un país nuevo solo admite localidades y puertos ([G-795](../../../GAPS.md)). Ningún esquema de hoy admite un código más en CD-02 ([G-796](../../../GAPS.md)). Mismo turno, asientos y outbox que los puertos ([D-117](../../../DECISIONS.md#decisiones-locales)).
- **Puertos a mano (2026-12-31):** TL-02 y TL-04 registran y corrigen el puerto que UNECE aún no publica, y PL-09 y PL-10 desactivan y reactivan cualquier lugar. Cada cambio deja su asiento y sale por el mismo outbox que una importación ([D-117](../../../DECISIONS.md#decisiones-locales)). Sin migración. Los cambios a mano y el proceso que aplica las sucesiones esperan el mismo turno (`mdm_geo.place_tree`): si no llega en 10 segundos, la petición responde `503` y se puede repetir. Los recintos propios son ubicaciones del tenant, así que TL-05 y TL-06 no se sirven.
- **Servicios (2026-12-31):** S-01 a S-28 y los catálogos SC-03 a SC-05 de [API-MDM-004](../../../docs/02-diseno/openapi-servicios-mdm-004.yaml) bajo `/api/v1/services` y `/api/v1/catalogs`: alta, activación con segunda persona, usos, tributación, historial, referencias externas y con qué empresas y unidades de negocio se usa cada uno ([D-111](../../../DECISIONS.md#decisiones-locales), [D-118](../../../DECISIONS.md#decisiones-locales), [D-120](../../../DECISIONS.md#decisiones-locales)). El tenant interno mantiene los tipos de afectación y los códigos de detracción con sus tramos, SC-16 a SC-27, y marca los que contrastó con la fuente oficial ([D-119](../../../DECISIONS.md#decisiones-locales), [D-135](../../../DECISIONS.md#decisiones-locales)). Migración `AsociacionesDeServicios`; deshacerla se detiene con el error 51000 si hay algo guardado. Cada cambio de un servicio sale a Kafka en `mdm.service.state` ([contrato](../../../docs/02-diseno/asyncapi-servicios-mdm-001.yaml)); migración `EventoDeServicios`. Límites: [G-809](../../../GAPS.md) y [G-810](../../../GAPS.md).
- **Unidades de negocio y relaciones (2026-12-31):** BU-01 a BU-06, R-01 a R-04 y los catálogos C-04, C-24, C-25, C-27 a C-31 y C-36 de [API-MDM-002](../../../docs/02-diseno/openapi-party-mdm-002.yaml): con qué líneas y sistemas opera cada empresa del grupo, y quién es matriz, integrante o agente de quién ([D-114](../../../DECISIONS.md#decisiones-locales)). Migración `UnidadesDeNegocioYRelaciones`; deshacerla se detiene con el error 51000 si hay algo guardado. Una relación que aún no empezó se anula y cuenta en los roles en uso ([D-141](../../../DECISIONS.md#decisiones-locales)), con la migración `AnularRelacionesFuturas`: va antes que `mdm-api`, la versión anterior funciona con ella y deshacerla se detiene con el error 51000 si hay alguna anulada. Límites en [G-788](../../../GAPS.md), [G-789](../../../GAPS.md) y [G-872](../../../GAPS.md).
- **Lugares de llenado (2026-12-31):** F-01 a F-15 y el catálogo C-26 de [API-MDM-002](../../../docs/02-diseno/openapi-party-mdm-002.yaml): dónde se llenan contenedores en cada sede, con sus zonas y el sitio registrado donde están ([D-118](../../../DECISIONS.md#decisiones-locales)). Migración `LugaresDeLlenado`; deshacerla se detiene con el error 51000 si hay algo guardado. No guarda qué IMO admite cada lugar ([G-801](../../../GAPS.md)).
- **Referencias externas (2026-12-31):** X-01 a X-04 de [API-MDM-002](../../../docs/02-diseno/openapi-party-mdm-002.yaml) bajo `/api/v1/external-references`, y S-22 a S-24 en cada servicio: con qué código conoce otro sistema a un socio, una sede, un rol o un servicio ([D-118](../../../DECISIONS.md#decisiones-locales)). Un código vinculado no se reutiliza, ni después de desvincularlo. MDM solo lo guarda: no envía nada al otro sistema. Migración `ReferenciasExternas`; deshacerla se detiene con el error 51000 si hay algo guardado.
- **Dirección neutral (2026-12-25):** una sede guarda `geoPlaceId` y ningún nombre de lugar; `ubigeo`, departamento, provincia y distrito se calculan al leer. El lugar es obligatorio si el país tiene niveles cargados; si no, la ciudad y la región van en `localityText` y `administrativeAreaText`. `formattedLines` la escribe con el formato de su país (CO-08), que es dato: Perú y Chile en `GeographySeed.cs`, y uno genérico para el resto. La migración `DireccionNeutral` quita las cuatro columnas peruanas y se detiene, sin borrar nada, si alguna sede las tiene rellenas.
- **Pendiente:** publicación de los socios y sus sedes ([G-312](../../../GAPS.md)), emisor real del portador ([G-315](../../../GAPS.md)). No lo despliegues con datos reales antes.

| Documento | Para qué |
| :--- | :--- |
| [Contrato de la API de Party](../../../docs/03-construccion/contrato-api-party-mdm-002.es.md) | Reglas comunes, `ETag`, errores y catálogo de `code`; cada área tiene su OpenAPI en [`docs/02-diseno`](../../../docs/02-diseno/hub-mdm.es.md) |
| [ADR-MDM-001](../../../reference/architecture/adrs/MDM-001-nomenclatura-y-conceptos-no-portables-de-mdm.es.md) | Modelo físico: esquema `mdm`, nombres, índices, `Version` como token |
| [D-074](../../../DECISIONS.md#decisiones-locales) | Decisión que autoriza el socio de negocio |
| [G-257](../../../GAPS.md) | Frontera de alojamiento de MDM, cerrada por [D-051](../../../DECISIONS.md#decisiones-locales) (repositorio propio) |

## Estructura

| Proyecto | Capa | Depende de |
| :--- | :--- | :--- |
| `Mdm.Domain` | Dominio: agregado `Party` con identificadores, roles, clasificaciones, sedes y unidades de negocio; `BusinessUnit`, `PartyRelationship`, `Location`, `TenantCompany` y los de Geografía | `BeyondNetCode.Shell.Ddd` ([D-087](../../../DECISIONS.md#decisiones-locales), [G-318](../../../GAPS.md)) |
| `Mdm.Application` | Casos de uso (MediatR, FluentValidation) y puertos; cada `Handle` lleva `[LoggerAspect]` | Domain, `BeyondNetCode.Shell.Aop.Aspects` |
| `Mdm.Infrastructure` | EF Core sobre SQL Server: repositorio, unidad de trabajo, almacén de lectura; registro de los aspectos | Application, `BeyondNetCode.Shell.Aop.DI` |
| `Mdm.Infrastructure.Migrations.SqlServer` | Migraciones de EF Core | Infrastructure |
| `Mdm.Presentation` | API HTTP (Minimal API con `MapGroup`) y autenticación, compuesta en bloques `IBootstrapper` | Application, Infrastructure, `BeyondNetCode.Shell.Bootstrapper` |
| `Mdm.Domain.Test`, `Mdm.Application.Test`, `Mdm.Infrastructure.Test` | Pruebas unitarias y de arquitectura | su capa |
| `Mdm.Infrastructure.IntegrationTest` | Migración, repositorio y lectura con SQL Server en contenedor | Infrastructure |
| `Mdm.Presentation.IntegrationTest` | En proceso con `WebApplicationFactory` y E2E con SQL Server en contenedor | Presentation |

Las pruebas de arquitectura comprueban que Domain no referencia otra capa y que Application no referencia Infrastructure ni Presentation.

## Requisitos

- SDK de .NET 10 (`global.json` en la raíz fija la banda 10.0 y el ejecutor de pruebas Microsoft Testing Platform).
- Node 24 y las dependencias de `src/` para usar Nx (opcional).
- **Docker** para las pruebas con SQL Server real (imagen `mcr.microsoft.com/mssql/server:2022-latest`; en Apple Silicon corre emulada, [G-320](../../../GAPS.md)).

## Uso

Desde `src/`, con Nx:

```bash
npx nx run mdm-api:build      # compila con SonarAnalyzer y avisos como error
npx nx run mdm-api:test       # pruebas con el suelo de suelos-pruebas.txt (compila antes)
npx nx run mdm-api:coverage   # cobertura de Domain + Application, umbral 80 %
npx nx run mdm-api:serve      # http://localhost:5265
```

Sin Nx, desde la raíz del repositorio (los gates recorren todas las soluciones `src/apps/*/*.slnx`):

```bash
bash scripts/verify-local.sh build
bash scripts/verify-local.sh tests-dotnet
bash scripts/coverage-dotnet.sh src/apps/mdm-api --ci
```

### Probar un proyecto

Con Microsoft Testing Platform, `dotnet test` toma el proyecto con `--project` y necesita la entrada estándar cerrada. El comando fiable es:

```bash
DOTNET_CLI_UI_LANGUAGE=en dotnet test --project src/apps/mdm-api/Mdm.Domain.Test/Mdm.Domain.Test.csproj </dev/null
```

No pases `--nologo`: rompe el ejecutor. Cambia el `.csproj` por el del proyecto que quieras.

### En el entorno local integrado de la suite

El entorno local de la suite vive en `satelite_ssm`: `scripts/entorno-local.sh arriba` levanta esta API junto con UMS, `ssm-api`, el shell y `mdm-web` (ver [su guía](https://github.com/beyondnetcode/satelite_ssm/blob/main/src/infra/local/README.md)). La toma del repositorio hermano `../satelite_mdm`, o del que indique `SATELITE_MDM`.

- **Dirección.** Escucha en `127.0.0.1:5265` y responde como `http://mdm-api.localhost:5265`.
- **Base de datos.** Usa la base `Mdm` del SQL Server del proyecto compose `suite-local` (`127.0.0.1:51433`). El script aplica las migraciones antes de arrancarla y le pasa la cadena en `ConnectionStrings__Mdm`.
- **Tokens.** Valida los portadores contra el JWKS del UMS local (`http://ums.localhost:5293/.well-known/jwks.json`), con emisor `ums-api` y audiencia `mdm-api`.
- **Prueba de humo.** `scripts/entorno-local.sh humo` llama a `mdm-api` con un token del UMS local.
  - Hoy responde `401` por audiencia, porque UMS emite `aud=ums-web-app`. El registro deja `Portador rechazado (SecurityTokenInvalidAudienceException)`.
  - Es lo esperado hasta que UMS emita el token según el cliente (ADR-0280 D2). La audiencia no se relaja.

### Pruebas con Docker

`Mdm.Infrastructure.IntegrationTest` y las suites `EndToEnd` de `Mdm.Presentation.IntegrationTest` levantan SQL Server con Testcontainers y aplican la migración antes de probar. **Arranca Docker antes.** Sin él, esas pruebas se **saltan con el motivo** y el gate `tests-dotnet` sigue pasando porque su suelo es el total descubierto: solo verifica compilación y descubrimiento ([G-329](../../../GAPS.md)). Un verde sin Docker no valida el motor.

```bash
DOTNET_CLI_UI_LANGUAGE=en dotnet test --project src/apps/mdm-api/Mdm.Infrastructure.IntegrationTest/Mdm.Infrastructure.IntegrationTest.csproj </dev/null
DOTNET_CLI_UI_LANGUAGE=en dotnet test --project src/apps/mdm-api/Mdm.Presentation.IntegrationTest/Mdm.Presentation.IntegrationTest.csproj </dev/null
```

## Configuración

Ninguna de estas claves es secreto versionable: los valores reales llegan por entorno o por un gestor de secretos, nunca por el repositorio (S-43).

| Clave | Para qué | Notas |
| :--- | :--- | :--- |
| `ConnectionStrings:Mdm` | Cadena de conexión a SQL Server | **Obligatoria**: sin ella la API no arranca. `appsettings.Development.json` trae un marcador con `<definir-fuera-del-repo>` en la contraseña |
| `Authentication:Issuer` | Emisor esperado del portador | Defecto `ums-api`; por confirmar ([G-315](../../../GAPS.md)) |
| `Authentication:Audience` | Audiencia esperada | Defecto `mdm-api`; por confirmar ([G-315](../../../GAPS.md)) |
| `Authentication:Jwks:Url` | URL del JWKS de UMS | **Marcador** `https://ums.invalid/…` en `appsettings.json`: hay que fijarla por entorno. Fuera de Development exige HTTPS. En Development, `http://ums.localhost:5293/.well-known/jwks.json`: el UMS del entorno local de la suite |
| `Authentication:Jwks:CacheMinutes` / `MinRefreshMinutes` | Vida del JWKS en memoria / mínimo entre recargas forzadas | 60 y 5 (ADR-0157 §4.4) |
| `TenantProjection:SystemCode` | Código de MDM en SSM | `MDM` en `appsettings.json`. Decide si el tenant tiene MDM contratado |
| `TenantProjection:BootstrapServers` | Kafka de la suite | Sin él no se consume y la proyección queda como esté. En el entorno local de la suite: `127.0.0.1:59092` |
| `Messaging:Kafka:BootstrapServers` | Kafka donde se publican lugares, ubicaciones y servicios | Sin él no se publica: los mensajes se acumulan en `mdm.OutboxMessages` y salen al configurarlo |
| `Messaging:Kafka:RepublishOnStartup` | Publicar el estado de todo al arrancar | Defecto `false`. Hace falta la primera vez, porque lo que cargan las migraciones y los servicios guardados antes del evento no pasaron por el outbox, y si se recrean los topics. Con la API en marcha, `POST /api/v1/event-republications` hace lo mismo sin reiniciar |
| `Messaging:Kafka:StalledAfter` | Cuánto puede esperar un mensaje antes de dar por atascado el outbox | Defecto `00:05:00` |
| `GeoImports:WorkerEnabled` | Procesar las importaciones en segundo plano en este proceso | `true` |
| `GeoSuccessions:WorkerEnabled` | Aplicar en este proceso las sucesiones aprobadas cuya fecha llegó | `true` |
| `TenantErasures:WorkerEnabled` | Borrar en este proceso los datos de los tenants que SSM pide | `true`. Si ninguna réplica lo hace, esos tenants siguen cerrados |
| `TenantErasures:BatchSize` | Cuántos socios, servicios o ubicaciones salen en cada transacción | `500` |
| `Authorization:Scopes:Read` / `Create`, `Update`, `Lifecycle` | Leer los socios de negocio / darlos de alta, cambiarlos, y desactivar y reactivar sus sedes | `mdm_ver_organizaciones.view` / `mdm_gestionar_organizaciones.manage` los tres: «Organizaciones» es como UMS llama a los socios de negocio ([D-116](../../../DECISIONS.md#decisiones-locales)) |
| `Authorization:Scopes:PartyApprove` | Suspender, activar y archivar socios, vencer identificadores, terminar roles y cerrar sedes | `mdm_aprobar_organizaciones.approve`, que UMS solo da al responsable ([D-140](../../../DECISIONS.md#decisiones-locales)) |
| `Authorization:Scopes:GeographyRead`, `RegionalRead`, `ServicesRead`, `TenantsRead` / `RegionalApprove` | Leer cada área / cambiar la configuración regional y las monedas | `mdm_ver_geografia.view`, `mdm_ver_configuracion_regional.view`, `mdm_ver_servicios.view`, `mdm_ver_inquilinos.view` / `mdm_gestionar_configuracion_regional.manage`. Cambiar lo regional pide además el tenant interno. `ServicesRead` o `Read`, cualquiera de los dos, bastan para listar los sistemas externos (C-09), las unidades de negocio (C-27) y las empresas que las operan (BU-06) ([D-133](../../../DECISIONS.md#decisiones-locales)) |
| `Authorization:Scopes:GeographyMaintain` / `GeographyApprove` | Subir una importación y proponer cambios / decidirlos y aprobarlos | `mdm_gestionar_geografia.manage` / `mdm_aprobar_geografia.approve` ([D-116](../../../DECISIONS.md#decisiones-locales)). Además, el tenant interno |
| `Authorization:Scopes:CatalogAdmin` | Mantener los sistemas externos | `mdm_gestionar_catalogos_de_partes.manage`, el que UMS ya emite ([D-106](../../../DECISIONS.md#decisiones-locales)) |
| `Authorization:Scopes:PartyCatalogAdmin` | Mantener las unidades de negocio y los roles de cada tipo de relación. Además, el tenant interno | `mdm_gestionar_catalogos_de_partes.manage`, el mismo de `CatalogAdmin` ([D-114](../../../DECISIONS.md#decisiones-locales)) |
| `Authorization:Scopes:ServiceCatalogAdmin` | Mantener las unidades de medida y las categorías de servicio. Además, el tenant interno | `mdm_gestionar_servicios.manage`, el que UMS ya emite ([D-109](../../../DECISIONS.md#decisiones-locales), [D-110](../../../DECISIONS.md#decisiones-locales)) |
| `Authorization:Scopes:ServicesMaintain` / `ServicesApprove` | Mantener los servicios del tenant / aprobar su activación y cambiarlos después | `mdm_gestionar_servicios.manage` / `mdm_aprobar_servicios.approve` ([D-116](../../../DECISIONS.md#decisiones-locales)) |
| `Authorization:Scopes:TaxCatalogAdmin` | Mantener los tipos de afectación y los códigos de detracción. Además, el tenant interno | `mdm_aprobar_servicios.approve`, el mismo de `ServicesApprove` ([D-119](../../../DECISIONS.md#decisiones-locales)) |
| `Authorization:Scopes:EventsRepublish` | Volver a publicar los eventos | El mismo valor que `GeographyApprove` ([D-096](../../../DECISIONS.md#decisiones-locales)). Además, el tenant interno |
| Paquete `Doukast.Tenancy.Projection` | Proyección del tenant de SSM | Se restaura de `../satelite_ssm/artifacts/nuget` (`dotnet pack` en ese satélite) hasta publicarse en un feed ([G-697](../../../GAPS.md)) |

### Orden de despliegue de los permisos

Los valores por omisión son las opciones que declara la spec de MDM en UMS (`satelite_ums/src/provisioning/mdm/mdm-suite.json`). Las de aprobar en Geografía, en Servicios ([D-116](../../../DECISIONS.md#decisiones-locales)) y en Organizaciones ([D-140](../../../DECISIONS.md#decisiones-locales)) son nuevas, así que el orden importa:

1. **Primero UMS.** Despliégalo con la spec que declara las tres opciones. La API y la web anteriores siguen funcionando: piden «Gestionar».
2. **Después, en `satelite_ums`, carga las opciones en todos los inquilinos.** Cada uno tiene su propia copia del sistema MDM. Repite esta orden hasta que termine en 0:

   ```bash
   node src/provisioning/inquilinos-sin-opciones.mjs --spec src/provisioning/mdm/mdm-suite.json --aplicar
   ```

   Sin `--aplicar` solo informa. Las variables y los casos que deja para una persona están en `satelite_ums/src/provisioning/suite/README.es.md`. No puede mirar a los inquilinos suspendidos: repítela cuando se activen.
3. **Solo entonces, `mdm-api` y la web, juntas.**

Si `mdm-api` y la web llegan antes que las opciones de un inquilino, nadie puede aprobar en Geografía ni en Servicios, y **ni el responsable puede suspender, activar o archivar un socio, vencer un identificador, terminar un rol o cerrar una sede**. La web esconde esos botones y el resto sigue igual. `mdm-api` lo avisa en su registro con el evento `authz.approval_scope_missing` (4031) cuando entra un `RESPONSABLE_MDM` que gestiona el área y no la aprueba. **Ese aviso no sirve para comprobar el despliegue:** sale una sola vez por área desde que arranca cada réplica, no dice de qué inquilino es y, si avisó por uno, no avisa por los demás ([G-869](../../../GAPS.md)). Lo que lo comprueba es el paso 2: la orden sin `--aplicar` debe terminar en 0, y los inquilinos que lista como «sin mirar, no están activos» quedan pendientes.

**Quien ya tenga la sesión abierta no tiene que volver a entrar.** Los permisos van en el token, que dura 15 minutos como mucho, y UMS los recalcula cada vez que el gateway lo renueva. Para eso su perfil tiene que estar enlazado a la plantilla que se publicó, como los que crea el cargador. La web los lee al cargar: para ver los botones hay que recargar la página. Hasta la renovación, el responsable puede recibir 403 en esas acciones; recargar también la provoca si el token tiene más de un minuto. Sí tiene que volver a entrar quien cambie de perfil, porque la renovación conserva el perfil con el que entró.

Mientras tanto, la API admite el permiso anterior con `Authorization__Scopes__PartyApprove=mdm_gestionar_organizaciones.manage`, `Authorization__Scopes__GeographyApprove=mdm_gestionar_geografia.manage`, `Authorization__Scopes__ServicesApprove=mdm_gestionar_servicios.manage` y `Authorization__Scopes__TaxCatalogAdmin=mdm_gestionar_servicios.manage`. Con eso, el analista vuelve a poder hacerlo. No devuelve los botones de la web, que lee sus opciones del código: para conservarlos, no despliegues la web nueva antes que UMS.

**Vuelta atrás.** Devuelve `mdm-api` y la web a la versión anterior, juntas y con la configuración de permisos que tenían. Las opciones nuevas de UMS se dejan puestas: «Gestionar» no cambia, así que la versión anterior sigue aprobando con él, y las de aprobar no las mira. Mientras dure, quien gestiona vuelve a poder aprobar.

### Orden de despliegue del evento de servicios

La versión anterior a `mdm.service.state` ([D-120](../../../DECISIONS.md#decisiones-locales)) no conoce ese topic. Si le toca vaciar el outbox y encuentra un mensaje de servicios, ese barrido falla entero: tampoco salen lugares ni ubicaciones.

**Al desplegar.**

1. Crea el topic `mdm.service.state`, compactado.
2. Aplica las migraciones y despliega `mdm-api`. Si es gradual, los eventos pueden retrasarse mientras una réplica vieja tenga el turno; nada se pierde de la cola.
3. **Cuando no quede ninguna réplica vieja,** pide una vez `POST /api/v1/event-republications` con `Services`. Antes no sirve: una réplica vieja cambia servicios sin emitir evento, y la copia de los demás sistemas quedaría atrasada.

**Vuelta atrás.** En este orden:

1. Para todas las réplicas de la versión nueva.
2. Revierte la migración `EventoDeServicios` (destino: `AsociacionesDeServicios`). Quita de la cola los mensajes de servicios y los identificadores de los usos.
3. Arranca la versión anterior.

Al volver a desplegar la nueva, repite el paso 3 del despliegue.

Desde esta versión, los mensajes de un flujo que `mdm-api` no conoce quedan pendientes sin frenar a los demás. Lo avisa una vez por flujo y arranque con el evento `outbox.unknown_stream` (5001), y `/health/outbox` los cuenta en `unknownStreamPending` sin cambiar su estado ni su código.

### Estados UNECE que faltaban

La migración `EstadosUneceQueFaltaban` ([D-123](../../../DECISIONS.md#decisiones-locales)) admite puertos con estado `RR`, `QQ` o `UR`, o sin estado. Cambia dos restricciones y ningún dato. La versión anterior de `mdm-api` funciona con ella puesta, pero no sabe leer esos puertos. La web anterior tampoco: rechaza la respuesta que traiga `RR`, `QQ` o `UR`. **Antes de importar UN/LOCODE,** en este orden:

1. Aplica la migración y despliega `mdm-api`, hasta que no quede ninguna réplica vieja.
2. Despliega la web nueva.
3. Pide recargar las pestañas de MDM que estén abiertas: siguen con la web anterior hasta que se recargan.

Los puertos que ya estaban cambian de estado con la importación siguiente. **Si ya aplicaste la edición 2025-1,** vuelve a subir el mismo archivo para cargar lo que quedó fuera (ver [Volver a subir un archivo ya aplicado](#volver-a-subir-un-archivo-ya-aplicado)).

**Vuelta atrás.** Mientras no se haya cargado ningún puerto de esos, basta con volver a la versión anterior de `mdm-api` y de la web y, si se quiere, revertir la migración (destino: `FechaDelLugarDeLaSede`). Después ya no: la versión anterior falla al leerlos, y la migración se detiene con el error 51000 porque darles otro estado sería inventar lo que dice UNECE. Las salidas son corregir hacia delante, restaurar la copia anterior a la importación o que una persona les dé a mano, con TL-04, uno de los once estados anteriores. Antes de volver, rechaza también los lotes de UN/LOCODE que estén en revisión.

### Volver a subir un archivo ya aplicado

La migración `ArchivosQueSeVuelvenASubir` ([D-126](../../../DECISIONS.md#decisiones-locales)) cambia el índice que impide repetir un archivo y no toca ningún dato. Aplícala antes de desplegar `mdm-api`: la versión anterior funciona con ella puesta y sigue sin admitir repetidos.

IM-02 admite otra vez un archivo ya aplicado cuando ahora se puede cargar una línea que quedó fuera. **El lote nuevo trae solo lo que quedó fuera:** no propone bajas ni toca lo que ese archivo ya cargó, así que esas correcciones hechas a mano se conservan. Una línea que quedó fuera y corresponde a un lugar que MDM ya tenía sí sale como cambio: revísala antes de aprobar. Si faltaba un país, o la carga anterior se acotó a otro, se miran todas sus líneas. Lo que sigue sin poder cargarse vuelve a salir como error.

Las filas que fallaron al aplicarse («Aplicado con errores») se reintentan igual ([D-131](../../../DECISIONS.md#decisiones-locales)): resuelve la causa que dice cada una y sube el mismo archivo. Si una falló porque alguien cambió el lugar a mano, el lote nuevo propone otra vez el dato de UNECE y pide siempre decisión ([D-138](../../../DECISIONS.md#decisiones-locales)): exclúyela en la pantalla o con IM-05 para conservar la corrección. Las bajas que fallaron no vuelven ([G-839](../../../GAPS.md)).

Si entretanto se aprueba una edición posterior del mismo país, aprobar el lote repetido responde 409 `geo.import.stale`: rechaza el lote o excluye sus diferencias con IM-05.

**Vuelta atrás.** Basta con volver a la versión anterior de `mdm-api`; el índice nuevo no le estorba. La migración (destino: `FechaDelLugarDeLaUbicacion`) solo se revierte si ningún archivo se cargó dos veces. Si alguno se cargó, se detiene con el error 51000 sin cambiar nada: déjala puesta.

### Fecha del lugar de una sede

La migración `FechaDelLugarDeLaSede` ([D-122](../../../DECISIONS.md#decisiones-locales)) añade una columna que admite nulo y no toca ningún dato. Aplícala antes de desplegar `mdm-api`: la versión anterior funciona con ella puesta, pero no escribe la fecha; si cambia el lugar de una sede que ya la tenía, deja la antigua.

**Vuelta atrás.** Basta con volver a la versión anterior de `mdm-api`; la columna no le estorba. Si además se revierte la migración (destino: `EventoDeServicios`), se pierden esas fechas y ningún otro dato: al volver a aplicarla, esas sedes salen otra vez como afectadas si su lugar cambió.

La migración `FechaDelLugarDeLaUbicacion` ([D-125](../../../DECISIONS.md#decisiones-locales)) hace lo mismo con las ubicaciones, con el mismo orden y la misma vuelta atrás (destino: `EstadosUneceQueFaltaban`). Al perder la fecha, vuelve a contar cuándo se creó la ubicación.

### Proyección del tenant de SSM

SSM es el maestro único del tenant (D-033 de `satelite_ssm`). MDM guarda una copia de solo lectura en `mdm.tenant`, y su configuración regional en `mdm.TenantRegion` (una fila si el tenant la eligió), que alimenta el consumidor de `ssm.tenant.state` del paquete `Doukast.Tenancy.Projection`.

- El `TenantId` de socios y ubicaciones es clave foránea a `tenant.SsmTenantParentId`: no hay datos de un tenant que la suite no conozca.
- Una petición cuyo tenant no está activo o en prueba, o no tiene MDM contratado, recibe `403` con `code: tenant-not-operative`; `title` y `detail`, en el idioma de `Accept-Language`, como los demás errores. El guardia va después de la autenticación.
- Solo el consumidor escribe la proyección. El `DbContext` rechaza esa escritura desde una petición.
- **Si falla la base** (0.7.0), un fallo pasajero se reintenta durante una hora antes de mandar el mensaje a `dlq.mdm.tenant-projection`, solo con su partición en pausa. Uno desconocido tiene cinco intentos, y un mensaje que no cumple el contrato no se repite.
- **Si falla Kafka,** el consumidor reintenta sin límite y `mdm-api` sigue en marcha, salvo con un error fatal del cliente de Kafka.
- **Alertas:** `tenant-projection.dead-lettered` (7002), porque un tenant dado de baja seguiría operativo, y `tenant-projection.kafka-failed` (7006) repetido, porque la proyección está parada, entera o en una partición. Que no salga el 7006 no prueba que esté sana. La recuperación está en el README de `Doukast.Tenancy.Projection`, en `satelite_ssm`.
- La migración `ProyeccionDelTenantDeSsm` deja una fila provisional `PENDING` por cada tenant que ya tenía datos; no opera hasta el primer estado de SSM.
- Cuando SSM pide borrar los datos de un tenant (`dataResetAt`: empieza de cero o se elimina), el consumidor solo apunta el borrado en `mdm.TenantErasures`, en la misma transacción que la proyección. Lo hace después un proceso de fondo, por lotes ([D-127](../../../DECISIONS.md#decisiones-locales)); ver [Borrado de los datos de un tenant](#borrado-de-los-datos-de-un-tenant).

### Borrado de los datos de un tenant

**Qué se borra.** Si el tenant se elimina, todo lo suyo. Si empieza de cero, lo creado hasta `dataResetAt`: socios con sus lugares de llenado, relaciones y unidades asignadas, ubicaciones, servicios, sistemas externos, referencias y revisiones de direcciones. Lo posterior se conserva y se desliga de lo borrado. Los asientos de `AuditEntries` se conservan (ADR-0016) y los datos de la plataforma no se tocan.

**Cómo.** Una réplica a la vez, en transacciones de 500 como mucho, salvo las empresas que son cliente unas de otras, que salen juntas ([G-821](../../../GAPS.md)). Cada servicio y cada socio sale entero en la suya. Si la réplica cae, otra sigue. **Lo ya borrado no vuelve,** aunque el resto falle. Un fallo se reintenta cada vez más tarde, hasta cada cinco minutos, sin frenar a otros tenants.

**Mientras dura,** la API responde a ese tenant `503` con `code: tenant.data_erasure_in_progress` y `Retry-After`, al leer y al escribir. A un tenant eliminado, `403`, como siempre. Los demás sistemas reciben las bajas poco a poco. Un tenant eliminado tarda al menos dos minutos en darse por borrado: así se borra también lo que guarde una petición que ya estaba en curso.

**Vigilancia.** `GET /health/tenant-erasures` responde `503` si un borrado que falla lleva más de 15 minutos sin avanzar, o si en ese tiempo no avanza ninguno, y `mdm-api` deja un error en su registro. Un tenant que solo espera su turno no cuenta como parado. Si un lote cede ante otra transacción o agota el tiempo, se repite con la mitad y queda un aviso con la fase, el tamaño y el error (`tenant_erasures.batch_split`); después vuelve a crecer hasta 500. Cuál es y por qué está en `mdm.TenantErasures` (`TenantId`, `LastError`). Alguien tiene que consultar esa sonda: MDM no avisa por su cuenta ([G-734](../../../GAPS.md)).

**Al desplegar.** Primero la migración `BorradosDeTenantPendientes`, que solo añade una tabla; la versión anterior funciona con ella puesta. Después `mdm-api`. Mientras quede una réplica vieja:

- si le llega el mensaje, borra como antes, de una sola vez;
- no sabe que hay un borrado pendiente, así que sigue atendiendo a ese tenant y puede enseñarle datos a medias.

**Vuelta atrás. Solo con `mdm.TenantErasures` vacía.** La versión anterior abriría un tenant a medio borrar y nadie terminaría. Espera a que la tabla se vacíe y vuelve entonces a la versión anterior. La tabla puede quedarse; revertir la migración (destino: `ArchivosQueSeVuelvenASubir`) se detiene con el error 51000 si hay alguna fila. Ese destino revierte antes `ContrasteYValoresDeTributos`, con sus propias condiciones ([abajo](#contraste-y-valores-de-los-códigos-tributarios)).

### Contraste y valores de los códigos tributarios

**Qué guarda.** Cada escritura de un tipo de afectación o de un código de detracción deja en `mdm.AuditEntries` el código (`SubjectCode`) y sus valores de antes y después (`ValuesBefore`, `ValuesAfter`, en JSON), en la misma transacción ([D-135](../../../DECISIONS.md#decisiones-locales)). Los asientos viejos quedan como estaban. Ninguna ruta los sirve todavía: se consultan en la base ([G-851](../../../GAPS.md)).

**Al desplegar.** Primero la migración `ContrasteYValoresDeTributos`, que añade columnas vacías y quita «(propuesta)» de siete nombres de catálogo si nadie los corrigió ([D-136](../../../DECISIONS.md#decisiones-locales)); la versión anterior funciona con ella puesta. Después `mdm-api` y, cuando no quede ninguna réplica vieja, la web. Mientras quede una:

- lo que se cambie por ella deja el asiento sin código ni valores;
- cualquier cambio suyo en un código contrastado, también activarlo o desactivarlo, le quita la marca;
- responde `404` a `POST …/verify`.

**Vuelta atrás.** Vuelve a la versión anterior de `mdm-api` y de la web y deja la migración puesta. Revertirla (destino: `BorradosDeTenantPendientes`) se detiene con el error 51000, sin borrar nada, si ya hay algún asiento con valores o algún código contrastado.

### Auditoría que no se modifica ni se borra

**Qué hace.** El trigger `TR_AuditEntries_AppendOnly` rechaza con el error 51670 cualquier `UPDATE` o `DELETE` sobre `mdm.AuditEntries`, también desde una consola y con cualquier usuario ([D-139](../../../DECISIONS.md#decisiones-locales), ADR-0016). Si iba en una transacción, se deshace entera. Cada asiento nuevo guarda además `CorrelationId`: el `trace-id` de la petición o, si no hay traza, el identificador que le da el servidor. Quien llama puede elegirlo con `traceparent`: sirve para seguir una petición, no como prueba. La IP no se guarda ([G-670](../../../GAPS-backlog.md)).

**Qué no cubre** ([G-863](../../../GAPS.md)). Quien tiene permiso `ALTER` sobre la tabla (su dueño, `db_owner`, `db_ddladmin`, `sysadmin`) puede vaciarla con `TRUNCATE`, que no activa triggers, desactivar el trigger o eliminar la tabla. Mientras `mdm-api` y las migraciones usen el mismo usuario, la aplicación tiene ese permiso.

**Recomendado cuando haya dos usuarios** ([G-322](../../../GAPS-backlog.md)). Uno aplica las migraciones y es dueño de las tablas; `mdm-api` usa otro, que no es dueño ni miembro de esos roles:

```sql
DENY UPDATE, DELETE, ALTER ON OBJECT::[mdm].[AuditEntries] TO [usuario_de_mdm_api];
```

Así tampoco puede usar `TRUNCATE` ni tocar el trigger. `DENY` no alcanza al dueño de la tabla ni a `sysadmin`, y hoy, con un solo usuario, no protegería.

**Al desplegar.** Primero la migración `AuditoriaInmutable`, que va después de `ContrasteYValoresDeTributos` y solo añade una columna vacía y el trigger; la versión anterior funciona con ella puesta, sin guardar la correlación. Después `mdm-api`. Dura menos de un segundo también con un millón de asientos, pero necesita la tabla para ella sola: si una transacción abierta la está usando, espera, y detrás esperan todas las lecturas y escrituras de auditoría. Aplícala con poca actividad y sin importaciones en marcha. Con EF Core se corta a los 30 segundos, no deja nada a medias y se puede repetir. Con `sqlcmd` no hay límite: pon `SET LOCK_TIMEOUT 10000;` al principio del script y usa `-b`.

**Vuelta atrás.** Vuelve a la versión anterior de `mdm-api` y deja la migración puesta: la protección sigue. **En la práctica, la migración no se puede revertir:** cada cambio que guarda la versión nueva lleva correlación y, con uno solo, revertirla (destino: `ContrasteYValoresDeTributos`) se detiene con el error 51000. El trigger impide además vaciar ese dato. Lo mismo pasa al revertir a cualquier migración anterior, que pasa antes por aquí. Si no hay ninguna correlación, quita el trigger y la columna, conserva los asientos y la base vuelve a admitir modificarlos y borrarlos; para antes todas las réplicas de la versión nueva. Si la reviertes con un script y `sqlcmd`, usa `-b`: sin él tampoco se pierde nada, pero `sqlcmd` termina con código 0 y el despliegue daría por buena una reversión que no se hizo ([G-322](../../../GAPS-backlog.md)).

### Escrituras que esperan su turno

Algunas escrituras dependen de datos que otra puede estar cambiando: un servicio y sus catálogos, un identificador de ubicación, el árbol de lugares y las relaciones entre socios. Esperan hasta diez segundos en total (`SessionLock`, [D-130](../../../DECISIONS.md#decisiones-locales)). Si no llega, la respuesta es `503` con `code: server.busy` y `Retry-After: 5`: no se guardó nada y se puede repetir. Si aparece a menudo, alguna escritura tarda demasiado o una sesión se quedó con el turno: en SQL Server se ve en `sys.dm_tran_locks`, con `resource_type = 'APPLICATION'`.

## Migraciones

> **`RetiradaDelModeloDeOrganizaciones` puede detenerse.** Elimina `Tenants`, `TenantBranches` y `BranchLifecycleEntries`. Si `mdm.Tenants` tiene filas, falla con el error 51000 sin borrar nada: guarda lo que necesites, vacía las tres tablas y vuelve a aplicarla.

Nada en el arranque de la API aplica migraciones. Las aplica **de forma explícita** `MdmDatabaseMigrator.MigrateAsync` (`Mdm.Infrastructure.Persistence`), que llama quien despliega o una prueba; cómo se invoca en cada entorno está por decidir ([G-322](../../../GAPS.md)).

Para generar o aplicar migraciones con `dotnet ef`, el proyecto de diseño es `Mdm.Infrastructure.Migrations.SqlServer`. Generar una migración no abre conexión; para `database update` o `script` contra una base real, la cadena va en una variable de entorno, nunca en un archivo:

```bash
export MDM_MIGRATIONS_CONNECTION='<cadena-de-conexión>'
```

## Contrato HTTP

Resumen de los socios de negocio; las demás rutas están en los OpenAPI de [`docs/02-diseno`](../../../docs/02-diseno/hub-mdm.es.md).

| Método | Ruta | Respuesta |
| :--- | :--- | :--- |
| `GET` | `/health` | `200` con `{"estado":"ok"}`. Anónimo; sonda de vida que no consulta dependencias |
| `GET` | `/health/outbox` | `200` con `estado` `ok` o `disabled` (sin Kafka); `503` con `stalled` si el primer mensaje de un flujo conocido espera más de `StalledAfter`. `unknownStreamPending` cuenta los de flujos desconocidos. Anónimo. No la uses como sonda de vida: reiniciar no arregla un Kafka caído |
| `POST` | `/api/v1/event-republications` | Vuelve a publicar los lugares (`Places`), o las ubicaciones (`Locations`) o los servicios (`Services`) de todos o de un `tenantId`. Solo el tenant interno |
| `GET` · `POST` | `/api/v1/parties` | Lista de socios por cursor (exige un filtro) · alta |
| `GET` · `PUT` · `DELETE` | `/api/v1/parties/{id}` | Ficha con todas sus partes · cambio de nombre · archivado |
| `POST` | `/api/v1/parties/{id}/suspend` · `/activate` | Suspende · reactiva |
| `GET` · `POST` | `…/identifiers` · `…/roles` · `…/establishments` | Partes del socio · alta de cada una |
| `POST` | `…/classifications` | Clasifica al socio |
| `POST` | `…/identifiers/{id}/expire` · `…/roles/{id}/terminate` · `…/classifications/{id}/end` | Terminan en una fecha |
| `POST` | `…/roles/{id}/suspend` · `/activate` | Suspende · reactiva el rol |
| `GET` · `PUT` · `DELETE` | `…/establishments/{id}` | Consulta · modificación · cierre |
| `POST` | `…/establishments/{id}/deactivate` · `/reactivate` | Desactiva · reactiva la sede |
| `GET` · `POST` | `/api/v1/catalogs/external-systems` | Sistemas externos del tenant ([D-106](../../../DECISIONS.md#decisiones-locales)): listar y registrar |
| `GET` · `PUT` | `/api/v1/catalogs/external-systems/{code}` | Ficha por código exacto y cambio. `POST …/deactivate` y `…/activate` lo desactivan y reactivan |
| `GET` · `POST` | `/api/v1/parties/{id}/business-units` | Unidades de negocio de una empresa del grupo ([D-114](../../../DECISIONS.md#decisiones-locales)): listar y asignar. `GET` · `PUT` en `…/{assignmentId}` y `POST …/{assignmentId}/end` |
| `GET` | `/api/v1/business-unit-assignments` | Qué empresas usan una unidad o un sistema, por cursor (exige un filtro) |
| `GET` · `POST` | `/api/v1/party-relationships` | Relaciones entre socios (exige un filtro) · inicio. `GET …/{id}` y `POST …/{id}/end` |
| `GET` · `POST` | `/api/v1/catalogs/business-units` | Catálogo de unidades: listar y registrar. `GET` · `PUT …/{code}`, `POST …/deactivate` y `…/activate` |
| `GET` · `PUT` | `/api/v1/catalogs/relationship-kinds` · `…/{code}/role-rules` | Tipos de relación · cambio de los roles admitidos. `GET …/role-rules/impact` dice qué relaciones lo impiden |
| `GET` | `/api/v1/catalogs/identifier-schemes` · `party-role-types` · `party-classification-schemes` · `establishment-kinds` | Catálogos, solo lectura |

Todo lo demás exige portador válido (`401` sin él). Los errores son `application/problem+json` (RFC 9457) con la extensión `code`; `title` y `detail` van en español o en inglés según `Accept-Language` (español si falta), y `code` no cambia (D-086).

### Segmentación: solo por tenant

MDM acota todos los datos **solo** por el tenant del portador (claim `tenant_id`). Las sedes son datos maestros del tenant y no filtran ninguna consulta ni escritura (decisión del propietario 2026-12-18, deja sin efecto D-058). La antigua cabecera `X-Branch-Id` se ignora: con ella o sin ella la respuesta es la misma.

## Paquetes y pruebas

Las versiones se fijan en [`src/Directory.Packages.props`](../../Directory.Packages.props) (Central Package Management, ADR-0066 §3.1) y cada proyecto restaura con su `packages.lock.json`. FluentAssertions queda en 7.2.2, la última con licencia Apache 2.0 ([G-259](../../../GAPS.md)); MediatR, en 12.4.1, por la misma razón. El suelo de pruebas de cada proyecto está en [`suelos-pruebas.txt`](./suelos-pruebas.txt) y solo se revisa al alza; en los proyectos con contenedor es el total descubierto (ver arriba).

## Observabilidad

Solo log de ASP.NET Core a stdout, `/health` y `/health/outbox`. Con el outbox atascado, el despachador deja además un error en el log cada `StalledAfter`; para que alguien se entere, un monitor externo tiene que consultar la sonda o el log. La retención de esas señales la declara [DECISIONS.md](../../../DECISIONS.md#retención-y-protección-de-las-señales-de-observabilidad) ([G-004](../../../GAPS.md)).

---

<p align="center">
  <strong>© Organización S.A.</strong> · RUC 20100412447 · Operador Logístico Aduanero desde 1978
</p>
