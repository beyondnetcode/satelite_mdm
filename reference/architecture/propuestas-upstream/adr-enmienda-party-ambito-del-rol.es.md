# Propuesta al núcleo — borrador de ADR: el rol de una Party tiene ámbito y naturaleza, y su identidad es única por tenant

> **Qué es este archivo.** El borrador de un ADR para `organizacion_arch` que **amplía** [ADR-0264](https://github.com/organizacion-peru/organizacion-arch/blob/develop/reference/architecture/adrs/core/0264-el-maestro-de-partes-es-party-con-roles-y-sigue-los-dos-ejes-del-erp.es.md) (`Aceptado`) sin sustituirlo. **No vincula** hasta que se acepte allí (S-06, SD-03). El número se reclama al empujar, por eso es `NNNN`.
>
> **Estado del envío:** sin enviar. Lo decidió el propietario en [D-074](../../../DECISIONS.md#decisiones-locales); el análisis está en [AA-MDM-001](../../../docs/02-diseno/analisis-business-partner-mdm-001.es.md).

---

```yaml
adr: NNNN
estado: Borrador
supersede: []
deprecia_reglas: []
ambito_runtime: agnostico
```

## ADR NNNN: El rol de una Party tiene ámbito y naturaleza, y su identidad es única por tenant

> Estado: Borrador
> Fecha: 2026-12-25
> Owner: Arquitectura de la suite (aarroyo)
> Fase relacionada: Diseño
> Amplía: ADR-0264

### 1. Contexto

**La escena (ilustrativa).** Un tenant tiene dos empresas. Un proveedor trabaja con las dos, y una de ellas lo bloquea. En el ERP son dos registros sobre el mismo socio de negocio. En MDM el rol `SUPPLIER` es uno: o se bloquea para ambas o para ninguna. Al importar, las dos cuentas del ERP quedan colgadas del socio sin saber de qué empresa es cada una.

**El mecanismo.** ADR-0264 D2 define el rol como asignación con vigencia, pero no dice **ante quién** se cumple. Tampoco separa el papel estable de una empresa de la función que alguien cumple en un documento. Y su modelo nació para una sola organización: con varios tenants, un identificador único en toda la suite impediría que dos clientes registren al mismo proveedor.

### 2. Factores de Decisión

- Importar de SAP, Oracle o Dynamics 365 sin perder a qué empresa pertenece cada cuenta.
- No romper a quien ya consume los roles sin ámbito.
- No traer a MDM datos comerciales ni contables (ADR-0264 D2).
- Aislamiento por tenant.

### 3. Opciones Consideradas

| Opción | Ventajas | Desventajas |
|---|---|---|
| A. Dejar el rol global | Nada que cambiar | Pierde información al importar |
| B. Un agregado por cuenta de cliente y de proveedor | Es la forma de Oracle y de Dynamics 365 | Vuelve a crear un maestro por rol y atrae datos del ERP |
| **C. Ámbito opcional en el rol** | Aditivo; conserva el modelo | Dos lecturas del rol, con y sin empresa |

### 4. Decisión

**Opción C.**

**D1 — Ámbito.** Un rol puede indicar la empresa para la que vale: una Party del mismo tenant con rol `INTERNAL_COMPANY` vigente. Sin empresa, vale para todo el tenant. MDM guarda el ámbito, la vigencia y el estado; las condiciones siguen en su dueño.

**D2 — Sin ambigüedad.** Para una misma Party y tipo de rol no se solapan en vigencia dos asignaciones de la misma empresa, ni una de todo el tenant con otra de una empresa.

**D3 — Naturaleza.** Cada tipo de rol declara si es estable (`STANDING`: cliente, proveedor, transportista) o la función de un documento (`TRANSACTIONAL`: consignatario, parte a notificar). En el maestro, la segunda solo indica que la Party es elegible; quién la cumple en cada operación lo guarda el sistema dueño del documento.

**D4 — Clasificación.** Lo que una Party **es** (forma jurídica, sector, entidad pública) es una clasificación con vigencia, no un rol ni un tipo nuevo. Los tipos siguen siendo dos: persona y organización.

**D5 — Unicidad por tenant.** El identificador `(país, esquema, valor)`, el código de la Party y la clave externa son únicos dentro del tenant.

**D6 — Referencia externa al rol.** La correspondencia con otro sistema puede apuntar a un rol, además de a la Party y al establecimiento.

**D7 — Un término, un significado.** `Party` es la raíz. `BusinessPartner` es su nombre público en pantallas, eventos y proyecciones, y no es otra entidad. `Organization` es solo un tipo de Party.

### 5. Consecuencias

#### Positivas

- La cuenta de un ERP llega con su empresa.
- Los consumidores actuales no cambian: un rol sin empresa significa lo mismo que hoy.

#### Desventajas / Compensaciones

- Bloquear a un proveedor en una sola empresa exige tener el rol por empresa, no uno global.
- La naturaleza y las clasificaciones son catálogos que alguien debe administrar.

#### Cuándo NO

Con una sola empresa propia por tenant y sin ERP, el ámbito no aporta y no se muestra.

#### Antes de aceptar

- ¿El modelo de dominio lo recoge? (evidencia: DOM-MDM-002 v0.2.0)
- ¿UMS acepta que la Party se identifique dentro de un tenant? (evidencia: respuesta de `organizacion-ums`)

### 6. Cumplimiento y Trazabilidad

| Ítem | Notas |
|---|---|
| Satélite que lo motiva | `organizacion-mdm`: D-074, G-736, G-738, G-740, AA-MDM-001 |
| ADR relacionados | ADR-0264, ADR-0265, ADR-0010 |

### 7. Historial de Cambios

| Versión | Fecha | Autor | Cambios |
| :--- | :--- | :--- | :--- |
| 0.1.0 | 2026-12-25 | aarroyo, con Claude Code | Borrador inicial |
