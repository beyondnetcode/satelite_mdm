# Análisis de arquitectura — Party, Business Partner y Organization en MDM

> **Código:** `AA-MDM-001`
> **Fase:** 2 — Diseño
> **Estado:** Borrador, versión 0.2.0. El propietario aprobó las seis decisiones de §10 el 2026-12-25 ([D-074](../../DECISIONS.md#decisiones-locales)). Falta construirlas.
> **Parte de:** [DOM-MDM-002](./modelo-dominio-organizacion-erp-mdm-002.es.md), [D-043](../../DECISIONS.md#decisiones-locales) y [D-067](../../DECISIONS.md#decisiones-locales); ADR-0264 y ADR-0265 de `organizacion_arch` (`Aceptado`)
> **Hub del área:** [MDM — Datos Maestros](./hub-mdm.es.md)

## 1. Recomendación

**Adoptar el modelo Business Partner completo, con `Party` como entidad raíz y `BusinessPartner` como nombre público. Retirar «Organización» como nombre del maestro.**

1. **El concepto.** MDM ya tiene la base: el contrato no se llama `Organization`, se llama `Party`, y el rol es una asignación con vigencia. «Organizaciones» solo queda en las pantallas, donde es incorrecto: deja fuera a las personas.
2. **El nombre.** Un término, un significado:

   | Término | Significado único | Dónde se usa |
   | :--- | :--- | :--- |
   | `Party` | Quién es: persona u organización, una sola vez por tenant | Dominio, base de datos, API |
   | `BusinessPartner` · «Socio de negocio» | La misma Party vista por quien consume MDM, con su identidad y sus roles. **No es otra tabla** | Pantallas, eventos y proyecciones (D-067) |
   | `Organization` | Uno de los dos valores de `Party.type` | Solo ahí |
   | `Tenant` | Quien contrata la suite. No es dato maestro de MDM | UMS y SSM |

3. **Lo que de verdad falta no es el nombre.** Son seis carencias del modelo que impedirían migrar de un ERP sin perder datos (§5). La más grave: **un rol no dice para qué empresa del grupo vale**.
4. **El momento es ahora.** `mdm-api` aún no tiene `Party`: guarda `Tenant` y `Branch`. Corregir el modelo antes de construirlo cuesta diseño; después, una migración de datos.

## 2. Qué hay hoy

La pregunta supone que la entidad se llama `Organization`. La revisión del código muestra otra cosa: **cuatro nombres para conceptos que se cruzan**.

| Dónde | Nombre | Qué es |
| :--- | :--- | :--- |
| Pantallas y rutas (`/mdm/organizaciones`) | Organización | La Party |
| Contrato y API (`mdm-contracts`, `/parties`) | `Party` | Persona u organización con identificadores, roles y establecimientos |
| «Conexiones», eventos y proyecciones | `BusinessPartner` | La Party, más una entidad por cada uno de 14 roles (D-067) |
| Dominio de `mdm-api` (`Mdm.Domain/Organization`) | `Organization` | **Otra cosa**: el agregado `Tenant` con `Branch` |

**Lo que ya está bien y se conserva:** el rol como asignación con vigencia, los identificadores `(país, esquema, valor)`, los establecimientos separados de las relaciones, las referencias externas en su propio agregado y los catálogos como dato.

## 3. Comparación de conceptos

| Criterio | `Party` | `BusinessPartner` | `Organization` |
| :--- | :--- | :--- | :--- |
| Qué afirma | Que alguien existe y es identificable | Que tenemos o podemos tener trato con él | Que no es una persona natural |
| Personas naturales | Sí | Sí | **No** |
| Autoridad portuaria, aseguradora sin contrato, empresa propia | Natural | Forzado: no son «socios» en sentido estricto | Sí |
| Depende de un rol | No | En el lenguaje común, sí. En SAP, no: es la identidad central | No |
| Quién lo usa como raíz | Oracle, Dynamics 365, UBL | SAP | Ninguno de los tres ERP |
| Lo entiende el usuario de negocio | Poco («parte» suena a contrato) | **Sí** | Sí, pero mal |
| Riesgo | Término técnico en pantalla | Asociarlo a SAP o exigir un rol para existir | Confundirlo con el tenant o con la estructura interna |

**Conclusión.** El `BusinessPartner` de SAP y la `Party` de Oracle y Microsoft son **la misma abstracción**: identidad única, con roles encima. La interoperabilidad depende de esa estructura, no de la palabra. `Organization` es un subtipo y no sirve como raíz.

### Por qué no renombrar la raíz a `BusinessPartner`

- Dos de los tres ERP y UBL llaman `Party` a la raíz. El ERP real del cliente no está confirmado ([G-545](../../GAPS-backlog.md)), y la suite es multi-tenant: habrá varios.
- Renombrar no mejora ninguna migración: lo que se traduce son claves, roles y ámbitos, y eso no cambia con el nombre.
- Obligaría a sustituir ADR-0264 D1 (`Aceptado`) y a tocar el contrato y 184 archivos de las librerías web: justo el cambio cosmético que se quiere evitar.

### Por qué no crear dos entidades, `Party` y `BusinessPartner`

Tendrían relación uno a uno, dos ciclos de vida y dos versiones. Sería volver a duplicar la identidad que el modelo quiere unificar.

## 4. Cómo lo resuelven los ERP

La columna «Confianza» de §12 dice qué se leyó en la fuente oficial y qué queda por comprobar.

| Tema | SAP S/4HANA | Oracle (TCA / Fusion) | Dynamics 365 Finance |
| :--- | :--- | :--- | :--- |
| Raíz | Business Partner (`BUT000`) | `HZ_PARTIES` | `DirPartyTable` |
| Tipos | Organización, persona y grupo | `ORGANIZATION`, `PERSON` y, según versión, `GROUP` | Organización y persona, como subtipos |
| Rol | Asignado al BP (`BUT100`) | Cuenta de cliente (`HZ_CUST_ACCOUNTS`) o proveedor (`POZ_SUPPLIERS`), con `PARTY_ID` | Registro de cliente o proveedor que apunta a la Party |
| **Ámbito del rol** | Datos por sociedad y por área de ventas o compras | La cuenta es una relación comercial; una Party puede tener varias | `CustTable` es **por empresa**; la Party es compartida |
| Contactos | El contacto es otro BP de tipo persona, unido por una relación (`BUR001`) | Persona y relación entre Parties | Persona unida a varias organizaciones (*Contact for Party*) |
| Direcciones | Tabla central (`BUT020`) | Ubicaciones y sitios de la Party, con su uso | Varias por Party, con propósito: facturación, entrega… |
| Organismo público | Organización, distinguida por clasificación | Igual | Igual |
| Empleado | Persona con su rol | Persona | Persona con rol *Worker* |

**Tres patrones comunes, y ninguno es el nombre:**

1. **La identidad se guarda una vez y los roles van encima.** MDM lo cumple.
2. **Cada rol existe dentro de una empresa.** «Cliente» significa «cliente *de* la empresa 1000». **MDM no lo tiene.**
3. **El cliente y la Party tienen claves distintas.** Un mismo socio puede ser varias cuentas. **MDM no puede enlazar la clave con el rol.**

Los gobiernos y las instituciones **no son un tipo** en ninguno de los tres: son organizaciones con una clasificación. Tampoco lo son los transportistas ni los agentes: son roles.

## 5. Carencias del modelo actual

| # | Carencia | Consecuencia al integrar un ERP | Gap |
| :--- | :--- | :--- | :--- |
| C1 | `PartyRole` no dice para qué empresa del grupo vale | Un proveedor bloqueado en una sociedad y activo en otra no se puede representar | [G-736](../../GAPS.md) |
| C2 | `ExternalReference` apunta a la Party o al establecimiento, nunca al rol | Dos cuentas de cliente del mismo socio quedan sin saber cuál es de quién | [G-736](../../GAPS.md) |
| C3 | Las personas están en el contrato, pero el alta las rechaza; y un contacto es texto dentro de una organización | No entran clientes persona natural. Quien es contacto de tres empresas se registra tres veces | [G-737](../../GAPS.md) |
| C4 | No hay clasificación: forma jurídica, sector, entidad pública | Se acaba resolviendo con roles; `PORT_INSTITUTION` ya mezcla qué es con qué papel cumple | [G-738](../../GAPS.md) |
| C5 | Un catálogo mezcla roles estables (`CUSTOMER`, `CARRIER`) con funciones de un embarque (`CONSIGNEE`, `NOTIFY_PARTY`) | Quien fue consignatario una vez queda como «rol vigente» sin que nadie lo termine | [G-738](../../GAPS.md) |
| C6 | La dirección solo existe en un establecimiento y sin propósito | No se distingue la fiscal de la de entrega, que los ERP sí separan | [G-739](../../GAPS.md) |

Hay además **una regla escrita que contradice el producto**: `INV-PTY-02` hace único el identificador «en toda la suite». Con varios tenants, dos clientes de la suite deben poder registrar el mismo RUC. Tiene que ser único **por tenant** ([G-740](../../GAPS.md)).

## 6. Modelo conceptual objetivo

```mermaid
erDiagram
    PARTY ||--o| ORGANIZATION_DETAILS : "si es ORGANIZATION"
    PARTY ||--o| PERSON_DETAILS : "si es PERSON"
    PARTY ||--|{ PARTY_IDENTIFIER : "se identifica con"
    PARTY ||--o{ PARTY_CLASSIFICATION : "se clasifica en"
    PARTY ||--o{ PARTY_ROLE : "cumple"
    PARTY ||--o{ ESTABLISHMENT : "opera en"
    PARTY ||--o{ PARTY_CONTACT : "atiende por"
    PARTY ||--o{ PARTY_RELATIONSHIP : "origen o destino"
    PARTY_ROLE }o--o| PARTY : "vale para la empresa"
    PARTY_CONTACT }o--o| PARTY : "es la persona"
    ESTABLISHMENT ||--o{ ESTABLISHMENT_PURPOSE : "sirve para"
    PARTY_ROLE_TYPE ||--o{ PARTY_ROLE : "tipifica"
    EXTERNAL_REFERENCE }o--|| PARTY : "PARTY"
    EXTERNAL_REFERENCE }o--o| PARTY_ROLE : "PARTY_ROLE"
    EXTERNAL_REFERENCE }o--o| ESTABLISHMENT : "ESTABLISHMENT"
```

Cada pregunta tiene un solo lugar donde se responde:

| Pregunta | Entidad | Ejemplo |
| :--- | :--- | :--- |
| ¿Quién es? | `Party` y su detalle | Transportes Andinos S.A.C. |
| ¿Cómo lo demuestra? | `PartyIdentifier` | RUC, DNI, LEI, GLN |
| ¿Qué clase de entidad es? | `PartyClassification` | Entidad pública; sector transporte |
| ¿Qué papel cumple, y para quién? | `PartyRole` | Proveedor **de** la empresa 1000 |
| ¿Dónde opera, y para qué sirve el lugar? | `Establishment` y su propósito | Planta Ate: entrega |
| ¿Con quién se vincula? | `PartyRelationship` | Filial de Grupo Andino |
| ¿A quién llamo? | `PartyContact` | Jefa de cobranza |
| ¿Cómo lo llama otro sistema? | `ExternalReference` | ERP, cliente 412345 |

### Personas y organizaciones sin duplicar

- **Una raíz común y un detalle por tipo.** Identificadores, roles, relaciones y referencias cuelgan de `Party`, así que sirven para ambos. Solo cambian los nombres propios y los datos legales.
- **`type` no cambia nunca.** Un empresario individual es `PERSON` con identificador fiscal, no una organización.
- **Sin tipo `GROUP`.** Un grupo económico es una organización cabecera más relaciones `GROUP_MEMBER_OF`. Al importar un grupo de SAP o de Oracle, el traductor decide; se registra como excepción. Hoy esa relación solo admite empresas propias: hay que abrirla a cualquier organización.
- **El contacto puede enlazarse con su persona, sin obligar.** `personPartyId` es opcional: enlazar evita duplicar y no exige crear una ficha por cada teléfono, que además es dato personal.
- **El empleado no se modela.** Es de recursos humanos. MDM solo tendrá a la persona si un consumidor lo pide.

### El ámbito del rol

`PartyRole.companyPartyId` es opcional y apunta a una Party con rol `INTERNAL_COMPANY` del mismo tenant:

- **vacío**: el rol vale para todo el tenant; es el comportamiento actual;
- **con valor**: vale solo para esa empresa.

Dos roles del mismo tipo no se solapan **para la misma empresa**, ni uno de todo el tenant con otro de una empresa: así nunca hay duda de cuál manda. MDM guarda el ámbito, la vigencia y el estado; crédito, cuenta contable y condiciones de pago siguen en el ERP o en CMS (ADR-0264 D2).

### Extensibilidad

- **Rol, país, documento o clasificación nuevos:** una fila de catálogo.
- **Un rol con reglas propias:** un agregado aparte que referencia a la Party (`CarrierProfile`), nunca columnas en `Party`.
- **Un sistema nuevo de la suite:** consume `BusinessPartner` y guarda `ParentBusinessPartnerMdmId`, como ya hace.

## 7. Nomenclatura

`A` = ya existe, `N` = nuevo.

| Entidad | | Atributos principales |
| :--- | :---: | :--- |
| `Party` | A | `id`, `tenantId`, `type`, `code`, `displayName` (N), `status`, `version` |
| `OrganizationDetails` | N | `legalName`, `tradeName` (hoy en `Party`), `legalFormCode` |
| `PersonDetails` | N | `givenNames`, `familyNames` |
| `PartyIdentifier` | A | `countryCode`, `schemeCode`, `value`, `isPrimary`, `validFrom`, `validTo` |
| `PartyClassification` | N | `schemeCode`, `value`, `validFrom`, `validTo` |
| `PartyRole` | A | `roleTypeCode`, `status`, `validFrom`, `validTo`, `companyPartyId` (N) |
| `PartyRoleType` | A | `code`, `name`, `unEdifact3035Code`, `allowedPartyTypes`, `nature` (N: `STANDING` o `TRANSACTIONAL`) |
| `Establishment` | A | `code`, `kindCode`, `name`, `taxEstablishmentCode`, `address` |
| `EstablishmentPurpose` | N | `purposeCode` (`FISCAL`, `BILLING`, `DELIVERY`, `PICKUP`), `isDefault` |
| `PartyRelationship` | A | `fromPartyId`, `toPartyId`, `kindCode`, `validFrom`, `validTo` |
| `PartyContact` | A | `contactTypeCode`, `fullName`, `email`, `phone`, `personPartyId` (N) |
| `ExternalReference` | A | `systemCode`, `systemInstance`, `externalObjectType`, `externalKey`, `mdmObjectType` (N: valor `PARTY_ROLE`), `mdmObjectId` |

**Convenciones:**

- Entidades en singular y `PascalCase`; tablas en plural; campos JSON en `camelCase`; códigos de catálogo en `UPPER_SNAKE_CASE`.
- Relaciones con verbo y sentido, leídas del origen al destino: `PARENT_OF`, `GROUP_MEMBER_OF`, `AGENT_OF`, `LEGAL_REPRESENTATIVE_OF`.
- **Ningún nombre de un ERP dentro del dominio** (`KUNNR`, `CustAccount`): viven en `externalObjectType`.
- `id` es interno y nunca una clave del ERP; `code` no cambia ni se reutiliza.
- «Organization» deja de nombrar módulos: el espacio `Mdm.Domain.Organization` pasa a `Mdm.Domain.Parties`.

## 8. Estándares y correspondencias

| Estándar | Para qué usarlo |
| :--- | :--- |
| ISO 6523 | Código del esquema de identificación; ebCore define cómo escribirlo como URN |
| ISO 17442 (LEI) | Esquema de identificador opcional para entidades legales |
| ISO 20275 | Códigos de forma jurídica, para `legalFormCode` |
| GS1 GLN | Identificador de partes y lugares |
| UN/EDIFACT 3035 | Función de una parte en un documento. Encaja con los roles `TRANSACTIONAL` |
| OASIS UBL 2.x | Forma de la parte en documentos electrónicos: `Party`, `PartyIdentification`, `PartyLegalEntity`, `PartyTaxScheme` |
| ISO 3166-1 y UN/LOCODE | Países y lugares; ya adoptados (D-048) |

| MDM | SAP | Oracle | Dynamics 365 |
| :--- | :--- | :--- | :--- |
| `Party` | Business Partner | `HZ_PARTIES` | `DirPartyTable` |
| `PartyRole` `CUSTOMER` con empresa | Cliente en una sociedad | Cuenta de cliente | `CustTable` en una empresa |
| `PartyRole` `SUPPLIER` con empresa | Proveedor en una sociedad | `POZ_SUPPLIERS` y sus sitios | `VendTable` en una empresa |
| `Establishment` con propósito | Dirección con su uso | Sitio de la Party con su uso | Dirección con propósito |
| `PartyRelationship` | Relación entre BP | Relación entre Parties | Relación entre Parties |
| `INTERNAL_COMPANY` | Sociedad | Entidad legal | Entidad legal |

**Orden de carga desde un ERP:** empresas propias → Parties sin duplicados por identificador → establecimientos → roles con su empresa → relaciones → referencias externas. Sin el ámbito del rol, los pasos 4 y 6 pierden información.

## 9. Del modelo actual al recomendado

| Aspecto | Hoy | Recomendado | Tipo de cambio |
| :--- | :--- | :--- | :--- |
| Nombre en pantalla | Organizaciones | Socios de negocio | Texto; la ruta antigua redirige |
| Raíz | `Party` en el contrato, `Tenant` en `mdm-api` | `Party` en ambos | Construida el 2026-12-25 ([D-074](../../DECISIONS.md#decisiones-locales)); falta retirar `Tenant` ([G-552](../../GAPS-backlog.md)) |
| Nombre legal | En `Party`, obligatorio | En el detalle, según el tipo; `displayName` común | **Rompe el contrato** |
| Rol | Global | Con empresa opcional | Aditivo |
| Referencia externa | A la Party o al establecimiento | También al rol | Aditivo |
| Clasificación | No existe | Catálogo y asignación | Aditivo |
| Propósito de la dirección | No existe | Catálogo y asignación | Aditivo |
| Persona | Rechazada | Permitida con su control de datos personales | Aditivo, bloqueado por [G-534](../../GAPS-backlog.md) |
| Unicidad del identificador | «En toda la suite» | Por tenant | Corrige la regla antes de construirla |

### Ventajas

- Un ERP se importa sin perder a qué empresa pertenece cada cuenta.
- Una sola identidad para clientes, proveedores, personas e instituciones.
- Casi todo es aditivo: quien ya consume `BusinessPartner` no se rompe.
- El usuario ve un término que conoce, y el dominio no depende de un fabricante.

### Desventajas

- Siguen existiendo dos nombres, `Party` y `BusinessPartner`. Se controla con la tabla de §1; si no se respeta, vuelve la confusión.
- El rol por empresa complica la pantalla. Con una sola empresa propia, el campo no se muestra.
- Más catálogos que alguien debe administrar ([G-555](../../GAPS-backlog.md)).
- Las personas traen obligaciones de la Ley 29733.

### Etapas

1. **Diseño.** Aprobar §10, actualizar DOM-MDM-002 y llevar a `organizacion_arch` la enmienda de ADR-0264: ámbito del rol, naturaleza del rol y unicidad por tenant.
2. **Contrato y prototipo.** Añadir los campos aditivos y separar el detalle por tipo. Cambiar los textos: 64 archivos de `mdm-app` dicen «organización», y no todos se refieren al maestro, así que no vale un reemplazo automático.
3. **`mdm-api`.** Construir `Party` ya con el modelo final. `Tenant` y `Branch` se retiran cuando UMS y SSM tengan su contrato ([G-553](../../GAPS-backlog.md)).
4. **Personas**, cuando el control de datos personales esté decidido.
5. **Primera importación real** desde un ERP, que es la prueba del modelo.

**Riesgo principal:** construir `Party` en `mdm-api` antes de la etapa 1. Añadir la empresa al rol cuando ya haya datos obliga a preguntar, rol por rol, a cuál pertenece.

## 10. Decisiones aprobadas

El propietario aprobó las seis, tal como se recomendaban, el 2026-12-25 ([D-074](../../DECISIONS.md#decisiones-locales)).

| # | Decisión | Recomendación |
| :--- | :--- | :--- |
| DA-1 | Nombre de la raíz | `Party`. Si se prefiere un único término en todo, elegir `BusinessPartner` **ahora**, antes de construir `mdm-api`, sustituyendo ADR-0264 D1 |
| DA-2 | Nombre en pantalla | «Socios de negocio» |
| DA-3 | Rol con empresa opcional | Sí |
| DA-4 | Separar roles estables de funciones de un embarque | Sí, con `nature` |
| DA-5 | Clasificación propia, sin tipos nuevos de Party | Sí |
| DA-6 | Unicidad del identificador por tenant | Sí |

## 11. Qué no resuelve este análisis

- Qué ERP usa cada cliente y cómo está configurado ([G-545](../../GAPS-backlog.md)). Las correspondencias de §8 son del producto estándar.
- Quién manda en cada atributo ([G-533](../../GAPS-backlog.md)) y cómo se fusionan duplicados ([G-537](../../GAPS-backlog.md)). Las dos hacen falta antes de la primera importación.
- Si ya se pueden guardar personas. El código de los contactos (`contacts.ts`) cita ADR-0294 de `organizacion_arch` como aceptado, pero [G-534](../../GAPS-backlog.md) sigue pendiente y el alta de personas se rechaza. Hay que contrastarlo.

## 12. Fuentes y confianza

Consultadas el 2026-12-25.

| Afirmación | Fuente | Confianza |
| :--- | :--- | :--- |
| SAP: un socio cliente y proveedor es un solo BP; datos generales en `BUT000`, `BUT100` y `BUT020`; organizaciones, personas y grupos | [SAP Learning, modelo integrado del BP](https://learning.sap.com/courses/sap-master-data-governance-on-sap-s-4hana/explaining-the-integrated-object-model-for-the-business-partner) | Leída |
| SAP: contacto como relación `BUR001` | [SAP Help, Contact Person](https://help.sap.com/docs/SAP_S4HANA_CLOUD/f86dc2eb1f8b48c880a7607213104b27/0cd54e10713244d0b958039cb746847b.html) | Extracto del buscador; la página no se pudo leer |
| Oracle: proveedor con `PARTY_ID` obligatorio hacia `HZ_PARTIES` | [`POZ_SUPPLIERS`](https://docs.oracle.com/en/cloud/saas/procurement/26d/oedmp/pozsuppliers-9830.html) | Leída |
| Oracle: tipos de Party y varias cuentas por Party | [Guía de referencia de TCA](https://docs.oracle.com/cd/E18727_01/doc.121/e13569/T169891T169898.htm) | Extracto del buscador; es de E-Business Suite 12.1 |
| Dynamics 365: Party, roles, propósitos de dirección y *Contact for Party* | [Party y libreta global](https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/data-entities/dual-write/party-gab) | Leída |
| Dynamics 365: Party compartida, `CustTable` por empresa | [Comportamiento entre empresas](https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/data-entities/cross-company-behavior) | Leída |
| ISO 6523 y su URN | [OASIS ebCore Party Id Type](https://docs.oasis-open.org/ebcore/PartyIdType/v1.0/PartyIdType-1.0.html) | Extracto del buscador |
| UBL: componentes de `Party` | [UBL 2.4, modelo](https://docs.oasis-open.org/ubl/os-UBL-2.4/mod/summary/reports/UBL-DigitalAgreement-2.4.html) | Extracto del buscador |
| LEI | [GLEIF, ISO 17442](https://www.gleif.org/en/about-lei/iso-17442-the-lei-code-structure) | Extracto del buscador |
| UN/EDIFACT 3035, sitios de Oracle, entidades legales y tratamiento de organismos públicos y empleados | — | **Conocimiento general, sin verificar**; comprobar antes de la primera importación |

## 13. Historial de cambios

| Versión | Fecha | Autor | Cambios |
| :--- | :--- | :--- | :--- |
| 0.2.0 | 2026-12-25 | aarroyo, con Claude Code | Aprobadas las seis decisiones ([D-074](../../DECISIONS.md#decisiones-locales)); precisada la regla de solape del rol |
| 0.1.0 | 2026-12-25 | aarroyo, con Claude Code | Versión inicial, a pedido del propietario |
