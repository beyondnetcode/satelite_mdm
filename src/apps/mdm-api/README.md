# mdm-api — servicio .NET de MDM

Backend de **MDM** (Sistema de Datos Maestros de la suite) sobre .NET 10 LTS, con Clean Architecture y Minimal APIs. Hoy implementa el CRUD del **maestro de organización (`Tenant`) y sede (`Branch`)**, autorizado por [D-031](../../../DECISIONS.md#decisiones-locales), y el núcleo del **socio de negocio (`Party`)**, autorizado por [D-074](../../../DECISIONS.md#decisiones-locales).

> **Repositorio propio.** MDM es un sistema propio de la suite y desde [D-051](../../../DECISIONS.md#decisiones-locales) vive en su satélite, `satelite_mdm`, conforme a ADR-0099 D2; el alojamiento provisional de [D-027](../../../DECISIONS.md#decisiones-locales) terminó ([G-257](../../../GAPS.md), cerrado). `Party` convive con las tablas `Tenants` y `TenantBranches`, sin enlace entre ellos, hasta que estos se retiren ([G-552](../../../GAPS-backlog.md)).

## Estado

- **Hecho:** catorce endpoints de organización y sede bajo `/api/v1` (alta, consulta, listado, modificación, suspensión, reactivación, archivado; sedes con desactivación, reactivación y cierre), concurrencia optimista con `ETag` e `If-Match`, errores como Problem Details con `code`, autenticación por portador RS256 contra el JWKS de UMS y persistencia en SQL Server con EF Core (esquema `mdm`, migración `InitialCreate`).
- **Socios de negocio (2026-12-25):** 28 operaciones de [API-MDM-002](../../../docs/02-diseno/openapi-party-mdm-002.yaml) bajo `/api/v1/parties` y `/api/v1/catalogs`: alta, identificadores, roles por empresa del grupo, clasificación, sedes con propósito y catálogos en lectura. Migración `SociosDeNegocio`, probada con SQL Server en contenedor. Lo que falta está en [G-741](../../../GAPS.md) y [G-742](../../../GAPS.md).
- **Empresa del tenant (2026-12-29):** P-32 a P-34 de [API-MDM-002](../../../docs/02-diseno/openapi-party-mdm-002.yaml) en `/api/v1/tenant-company`: consultar, declarar o cambiar, y quitar el socio de negocio que es la propia empresa del tenant. Es opcional y de uno a uno; exige una organización del mismo tenant con el rol `INTERNAL_COMPANY` vigente ([D-080](../../../DECISIONS.md#decisiones-locales)). Migración `EmpresaDelTenant`. Se elige en la ficha del propio tenant, en «Inquilinos». Pendientes en [G-769](../../../GAPS.md).
- **Tenants de la suite (2026-12-29):** P-35 y P-36 de [API-MDM-002](../../../docs/02-diseno/openapi-party-mdm-002.yaml) en `/api/v1/suite-tenants`, en solo lectura sobre `mdm.tenant`, la copia que llega de SSM. Un tenant interno los ve todos; los demás, solo el suyo. Piden el permiso `mdm_ver_inquilinos.view` de UMS ([D-082](../../../DECISIONS.md#decisiones-locales)).
- **Lugares de Geografía (2026-12-25):** seis lecturas de [API-MDM-003](../../../docs/02-diseno/openapi-geografia-mdm-003.yaml) bajo `/api/v1/geo`: niveles de un país (CO-05), búsqueda (PL-01), lugar por código (PL-02), ficha (PL-04), nombres (PL-06) y códigos (CD-01). La migración `LugaresDeGeografia` carga nueve países y las divisiones completas del Perú y de Chile desde `Mdm.Infrastructure.Migrations.SqlServer/Data/`. Para añadir un país basta su archivo y su escalera en `GeographySeed.cs`, en una migración nueva. Límites en [G-746](../../../GAPS.md) y [G-747](../../../GAPS.md).
- **Ubicaciones (2026-12-25):** once operaciones de [API-MDM-007](../../../docs/02-diseno/openapi-ubicaciones-mdm-007.yaml) bajo `/api/v1/locations` y `/api/v1/catalogs/location-types`: un sitio con dirección, punto e identificadores que se registra una vez y usan los establecimientos de varios socios ([D-076](../../../DECISIONS.md#decisiones-locales)). También se sirve SC-01, `/api/v1/geo/code-schemes`: qué codificaciones hay y cuál es la principal. Faltan las áreas.
- **Geocodificación (2026-12-26):** LO-12, `POST /api/v1/locations/point-proposals`, propone puntos para una dirección con Amazon Location y no guarda nada ([ADR-MDM-004](../../../reference/architecture/adrs/MDM-004-geocodificacion-con-amazon-location.es.md)). Está apagada (503 `geocoding.not_configured`) hasta definir en el entorno `Geocoding__Amazon__Region` (por ejemplo `sa-east-1`) y `Geocoding__Amazon__ApiKey`. La clave es un secreto: créala solo con permiso para `geo-places:Geocode` y no la escribas en el repositorio. Cada consulta se paga.
- **Sucesiones, zonas postales y nombres (2026-12-26):** SU-01 a SU-08, PZ-01 a PZ-05, PL-05, PL-07 y PL-08 de [API-MDM-003](../../../docs/02-diseno/openapi-geografia-mdm-003.yaml). Una fusión de distritos lista las direcciones afectadas y no cambia ninguna ([D-079](../../../DECISIONS.md#decisiones-locales)). Registrar lugares nuevos aún no ([G-767](../../../GAPS.md)).
- **Puertos, importación y eventos (2026-12-25):** puertos UN/LOCODE en lectura (TL-01, TL-03, TL-07) e importación con revisión (IM-01 a IM-07) de [API-MDM-003](../../../docs/02-diseno/openapi-geografia-mdm-003.yaml); cada cambio de un lugar o de una ubicación sale a Kafka por un outbox ([contrato](../../../docs/02-diseno/asyncapi-ubicaciones-mdm-008.yaml), [D-077](../../../DECISIONS.md#decisiones-locales)). Migración `PuertosImportacionesYEventos`, que no trae puertos: se cargan subiendo el archivo de UNECE. Pendientes en [G-757](../../../GAPS.md) a [G-763](../../../GAPS.md).
- **Dirección neutral (2026-12-25):** una sede guarda `geoPlaceId` y ningún nombre de lugar; `ubigeo`, departamento, provincia y distrito se calculan al leer. El lugar es obligatorio si el país tiene niveles cargados; si no, la ciudad y la región van en `localityText` y `administrativeAreaText`. `formattedLines` la escribe con el formato de su país (CO-08), que es dato: Perú y Chile en `GeographySeed.cs`, y uno genérico para el resto. La migración `DireccionNeutral` quita las cuatro columnas peruanas y se detiene, sin borrar nada, si alguna sede las tiene rellenas.
- **Sin validar:** las 73 pruebas que usan SQL Server real (21 en `Mdm.Infrastructure.IntegrationTest` y 52 E2E en `Mdm.Presentation.IntegrationTest`) **no se han ejecutado nunca** ([G-328](../../../GAPS.md)).
- **Pendiente:** publicación de `TenantEvent` ([G-312](../../../GAPS.md)), carga inicial desde UMS ([G-313](../../../GAPS.md)), autorización por permiso ([G-314](../../../GAPS.md)), emisor real del portador ([G-315](../../../GAPS.md)). No lo despliegues con datos reales antes.

| Documento | Para qué |
| :--- | :--- |
| [Contrato de la API](../../../docs/03-construccion/contrato-api-organizacion-sede-mdm-001.es.md) | Endpoints, `ETag`, errores y catálogo de `code`; fuente mientras no haya OpenAPI ([G-258](../../../GAPS.md)) |
| [Especificación técnica](../../../docs/03-construccion/especificacion-tecnica-organizacion-sede-mdm-001.es.md) | Diseño, decisiones de construcción, pruebas y riesgos |
| [ADR-MDM-001](../../../reference/architecture/adrs/MDM-001-nomenclatura-y-conceptos-no-portables-de-mdm.es.md) | Modelo físico: esquema `mdm`, nombres, índices, `Version` como token |
| [D-031](../../../DECISIONS.md#decisiones-locales) | Decisión que autoriza el CRUD |
| [G-257](../../../GAPS.md) | Frontera de alojamiento de MDM, cerrada por [D-051](../../../DECISIONS.md#decisiones-locales) (repositorio propio) |

## Estructura

| Proyecto | Capa | Depende de |
| :--- | :--- | :--- |
| `Mdm.Domain` | Dominio: agregado `Tenant` con sus `Branch`, y agregado `Party` con identificadores, roles, clasificaciones y sedes | `Unimar.Shells.Net.Ddd` ([G-318](../../../GAPS.md)) |
| `Mdm.Application` | Casos de uso (MediatR, FluentValidation) y puertos | Domain |
| `Mdm.Infrastructure` | EF Core sobre SQL Server: repositorio, unidad de trabajo, almacén de lectura | Application |
| `Mdm.Infrastructure.Migrations.SqlServer` | Migraciones de EF Core | Infrastructure |
| `Mdm.Presentation` | API HTTP (Minimal API con `MapGroup`) y autenticación | Application, Infrastructure |
| `Mdm.Domain.Test`, `Mdm.Application.Test`, `Mdm.Infrastructure.Test` | Pruebas unitarias y de arquitectura | su capa |
| `Mdm.Infrastructure.IntegrationTest` | Migración, repositorio y lectura con SQL Server en contenedor | Infrastructure |
| `Mdm.Presentation.IntegrationTest` | En proceso con `WebApplicationFactory` y E2E con SQL Server en contenedor | Presentation |

Las pruebas de arquitectura comprueban que Domain no referencia otra capa y que Application no referencia Infrastructure ni Presentation.

## Requisitos

- SDK de .NET 10 (`global.json` en la raíz fija la banda 10.0 y el ejecutor de pruebas Microsoft Testing Platform).
- Node 24 y las dependencias de `src/` para usar Nx (opcional).
- **Token de lectura del feed NuGet de `organizacion-peru`** para restaurar `Unimar.Shells.Net.Ddd` ([G-319](../../../GAPS.md)). `src/NuGet.Config` declara el feed; el token es de cada máquina y no se versiona (S-43).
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
- **Prueba de humo.** `scripts/entorno-local.sh humo` llama a `GET /api/v1/tenants` con un token del UMS local.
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
| Token del feed NuGet | Restaurar `Unimar.Shells.Net.Ddd` | Solo en la máquina de quien compila ([G-319](../../../GAPS.md)) |
| `TenantProjection:SystemCode` | Código de MDM en SSM | `MDM` en `appsettings.json`. Decide si el tenant tiene MDM contratado |
| `TenantProjection:BootstrapServers` | Kafka de la suite | Sin él no se consume y la proyección queda como esté. En el entorno local de la suite: `127.0.0.1:59092` |
| `Messaging:Kafka:BootstrapServers` | Kafka donde se publican lugares y ubicaciones | Sin él no se publica: los mensajes se acumulan en `mdm.OutboxMessages` y salen al configurarlo |
| `Messaging:Kafka:RepublishOnStartup` | Publicar el estado de todo al arrancar | Defecto `false`. Hace falta la primera vez, porque lo que cargan las migraciones no pasa por el outbox, y si se recrean los topics |
| `GeoImports:WorkerEnabled` | Procesar las importaciones en segundo plano en este proceso | `true` |
| `GeoSuccessions:WorkerEnabled` | Aplicar en este proceso las sucesiones aprobadas cuya fecha llegó | `true` |
| `Authorization:Scopes:GeographyMaintain` / `GeographyApprove` | Subir una importación / decidirla y aprobarla | Además, el tenant interno |
| Paquete `Doukast.Tenancy.Projection` | Proyección del tenant de SSM | Se restaura de `../satelite_ssm/artifacts/nuget` (`dotnet pack` en ese satélite) hasta publicarse en un feed ([G-697](../../../GAPS.md)) |

### Proyección del tenant de SSM

SSM es el maestro único del tenant (D-033 de `satelite_ssm`). MDM guarda una copia de solo lectura en `mdm.tenant`, y su configuración regional en `mdm.TenantRegion` (una fila si el tenant la eligió), que alimenta el consumidor de `ssm.tenant.state` del paquete `Doukast.Tenancy.Projection`.

- `Tenants.TenantId` (antes `OwnerTenantId`) es clave foránea a `tenant.SsmTenantParentId`: no hay organización de un tenant que la suite no conozca.
- Una petición cuyo tenant no está activo o en prueba, o no tiene MDM contratado, recibe `403` con `code: tenant-not-operative`. El guardia va después de la autenticación.
- Solo el consumidor escribe la proyección. El `DbContext` rechaza esa escritura desde una petición.
- La migración `ProyeccionDelTenantDeSsm` deja una fila provisional `PENDING` por cada tenant con organizaciones; no opera hasta el primer estado de SSM.
- Cuando SSM pide borrar los datos de un tenant (`dataResetAt`: empieza de cero o se elimina), `SqlServerTenantDataEraser` borra sus organizaciones, sus sedes y la bitácora de estas, en la misma transacción que la proyección. Si se elimina, borra todo. Si empieza de cero, borra las organizaciones creadas hasta `dataResetAt`, con todas sus sedes, y conserva las posteriores; una filial nueva de una matriz borrada se queda sin matriz y sube de versión. Los asientos de `AuditEntries` se conservan (ADR-0016) y los datos de la plataforma no se tocan. El vínculo con la empresa del tenant se borra junto con su socio de negocio; si el socio se conserva, el vínculo también. Necesita la migración `BorradoDeDatosDelTenant`.

## Migraciones

Nada en el arranque de la API aplica migraciones. Las aplica **de forma explícita** `MdmDatabaseMigrator.MigrateAsync` (`Mdm.Infrastructure.Persistence`), que llama quien despliega o una prueba; cómo se invoca en cada entorno está por decidir ([G-322](../../../GAPS.md)).

Para generar o aplicar migraciones con `dotnet ef`, el proyecto de diseño es `Mdm.Infrastructure.Migrations.SqlServer`. Generar una migración no abre conexión; para `database update` o `script` contra una base real, la cadena va en una variable de entorno, nunca en un archivo:

```bash
export MDM_MIGRATIONS_CONNECTION='<cadena-de-conexión>'
```

## Contrato HTTP

Resumen; el contrato completo está [aquí](../../../docs/03-construccion/contrato-api-organizacion-sede-mdm-001.es.md).

| Método | Ruta | Respuesta |
| :--- | :--- | :--- |
| `GET` | `/health` | `200` con `{"estado":"ok"}`. Anónimo; sonda de vida que no consulta dependencias |
| `GET` · `POST` | `/api/v1/tenants` | Lista paginada · alta (`201` con `{id, version}`, `Location` y `ETag`) |
| `GET` · `PUT` · `DELETE` | `/api/v1/tenants/{id}` | Consulta · modificación · archivado (`204` con `ETag`; escrituras exigen `If-Match`) |
| `POST` | `/api/v1/tenants/{id}/suspend` · `/activate` | Suspende · reactiva |
| `GET` · `POST` | `/api/v1/tenants/{id}/branches` | Sedes de la organización · alta de sede |
| `GET` · `PUT` · `DELETE` | `/api/v1/tenants/{id}/branches/{branchId}` | Consulta · modificación · cierre |
| `POST` | `…/branches/{branchId}/deactivate` · `/reactivate` | Desactiva · reactiva |
| `GET` · `POST` | `/api/v1/parties` | Lista de socios por cursor (exige un filtro) · alta |
| `GET` · `PUT` · `DELETE` | `/api/v1/parties/{id}` | Ficha con todas sus partes · cambio de nombre · archivado |
| `POST` | `/api/v1/parties/{id}/suspend` · `/activate` | Suspende · reactiva |
| `GET` · `POST` | `…/identifiers` · `…/roles` · `…/establishments` | Partes del socio · alta de cada una |
| `POST` | `…/classifications` | Clasifica al socio |
| `POST` | `…/identifiers/{id}/expire` · `…/roles/{id}/terminate` · `…/classifications/{id}/end` | Terminan en una fecha |
| `POST` | `…/roles/{id}/suspend` · `/activate` | Suspende · reactiva el rol |
| `GET` · `PUT` · `DELETE` | `…/establishments/{id}` | Consulta · modificación · cierre |
| `POST` | `…/establishments/{id}/deactivate` · `/reactivate` | Desactiva · reactiva la sede |
| `GET` | `/api/v1/catalogs/identifier-schemes` · `party-role-types` · `party-classification-schemes` · `establishment-kinds` | Catálogos, solo lectura |

Todo lo demás exige portador válido (`401` sin él). Los errores son `application/problem+json` (RFC 9457) con la extensión `code`; `title` y `detail` van en español o en inglés según `Accept-Language` (español si falta), y `code` no cambia (D-086). No hay documento OpenAPI todavía ([G-258](../../../GAPS.md)).

### Segmentación: solo por tenant

MDM acota todos los datos **solo** por el tenant del portador (claim `tenant_id`). Las sedes son datos maestros del tenant y no filtran ninguna consulta ni escritura (decisión del propietario 2026-12-18, deja sin efecto D-058). La antigua cabecera `X-Branch-Id` se ignora: con ella o sin ella la respuesta es la misma.

## Paquetes y pruebas

Las versiones se fijan en [`src/Directory.Packages.props`](../../Directory.Packages.props) (Central Package Management, ADR-0066 §3.1) y cada proyecto restaura con su `packages.lock.json`. FluentAssertions queda en 7.2.2, la última con licencia Apache 2.0 ([G-259](../../../GAPS.md)); MediatR, en 12.4.1, por la misma razón. El suelo de pruebas de cada proyecto está en [`suelos-pruebas.txt`](./suelos-pruebas.txt) y solo se revisa al alza; en los proyectos con contenedor es el total descubierto (ver arriba).

## Observabilidad

Solo log de ASP.NET Core a stdout y `/health`, como declara [DECISIONS.md](../../../DECISIONS.md#retención-y-protección-de-las-señales-de-observabilidad) ([G-004](../../../GAPS.md)).

---

<p align="center">
  <strong>© Organización S.A.</strong> · RUC 20100412447 · Operador Logístico Aduanero desde 1978
</p>
