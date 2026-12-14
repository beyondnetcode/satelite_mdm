import {
  MdmProblemError,
  type ActivationRequirement,
  type BadRequestCode,
  type ConflictCode,
  type DangerousGoodsImportResult,
  type MdmProblem,
  type PortInstitutionImportReport,
  type RoleRuleProblem,
  type UnprocessableCode,
  type UsageKind,
} from '@mdm/contracts';

/*
 * Respuestas de error del mock con la forma exacta del contrato (Problem Details con `code`). El `instance`
 * hace de código de correlación, como lo hará el servidor. Como `mdm-api` desde API-MDM-002 0.29.0 (ADR-0172 §2.5, G-1465 y
 * G-1466), cada respuesta lleva `errorCode` (el código exacto cuando el mock lo conoce; si no, el `code`) y, si trae `errors`,
 * `brokenRules` con una entrada por campo y código. El mock no tiene el catálogo de textos de la API: su `message` es genérico y
 * su `detail` sigue vacío, así que la interfaz usa su microcopia.
 */

let sequence = 0;

function correlation(): string {
  sequence += 1;
  return `mock-mdm-${String(sequence).padStart(5, '0')}`;
}

/** Campos comunes de cada respuesta de error: sin detalle técnico y con su correlación. */
function common(title: string) {
  return { title, detail: null, instance: correlation(), errors: {} };
}

/** Texto de cada regla rota del mock: la API pone el de su catálogo; aquí basta uno genérico y amable. */
const RULE_MESSAGE = 'Revisa este dato.';

function raise(problem: MdmProblem, errorCode: string = problem.code): never {
  const brokenRules = Object.entries(problem.errors).flatMap(([property, codes]) => codes.map((code) => ({ property, code, message: RULE_MESSAGE })));
  const full: MdmProblem = { ...problem, errorCode, ...(brokenRules.length === 0 ? {} : { brokenRules }) };
  throw new MdmProblemError(full, full.instance ?? 'mock-mdm');
}

export function conflict(code: ConflictCode): never {
  return raise({ ...common('Conflicto con el estado actual'), status: 409, code });
}

/** RG-06 (D-1062): `409` `logistics.regime_has_active_types` con los tipos activos que hay que desactivar antes. */
export function regimeHasActiveTypes(activeTypes: readonly string[]): never {
  return raise({ ...common('Conflicto con el estado actual'), status: 409, code: 'logistics.regime_has_active_types', activeTypes });
}

/** `409` con `detail` (p. ej. `logistics.port_institution.duplicate` nombra la asociación existente, PROP-MDM-008 §3.3). */
export function conflictWithDetail(code: ConflictCode, detail: string): never {
  return raise({ ...common('Conflicto con el estado actual'), detail, status: 409, code });
}

/** `422` `logistics.port_institution.import_invalid` con el informe de la carga (PROP-MDM-008 §4.3). */
export function importInvalid(importReport: PortInstitutionImportReport): never {
  return raise({ ...common('La carga tiene errores'), status: 422, code: 'logistics.port_institution.import_invalid', importReport });
}

/** `422` `party_relationship.role_required` o `role_not_current` con la extensión del extremo y los roles exigidos (0.8.0, G-790). */
export function roleRuleBroken(code: 'party_relationship.role_required' | 'party_relationship.role_not_current', roleRule: RoleRuleProblem): never {
  return raise({ ...common('Valor no admisible'), status: 422, code, roleRule });
}

export function unprocessable(code: UnprocessableCode): never {
  return raise({ ...common('Valor no admisible'), status: 422, code });
}

/** `422` de negocio con el campo que lo causa en `errors` (p. ej. los IMO admitidos del lugar, API-MDM-002 §5.10). */
export function unprocessableIn(code: UnprocessableCode, field: string): never {
  return raise({ ...common('Valor no admisible'), status: 422, code, errors: { [field]: [code] } });
}

/** `422` `validation.out_of_range` (API-MDM-005 §3.4 y §5) con el campo en `errors`. */
export function outOfRange(field: string): never {
  return raise(
    { ...common('Valor fuera de rango'), status: 422, code: 'validation.out_of_range', errors: { [field]: ['validation.out_of_range'] } },
    // Como `mdm-api`: el código exacto de los pies fuera de 10..60, que el contrato publica como `validation.out_of_range`.
    'logistics.container_size.feet_out_of_range',
  );
}

/** `400` `validation.failed` con un solo campo, el de la primera regla rota (contrato §2). */
export function invalid(field: string, rule: string): never {
  return raise({ ...common('Revisa los campos'), status: 400, code: 'validation.failed', errors: { [field]: [rule] } }, rule);
}

/** `422` `validation.filter_required` con `requiredFilters` (ADR-0283 D2, igual que `mdm-api`). */
export function filterRequired(requiredFilters: readonly string[]): never {
  return raise({
    ...common('Falta el filtro mínimo'),
    status: 422,
    code: 'validation.filter_required',
    errors: { filter: ['validation.filter_required'] },
    query: { requiredFilters },
  });
}

export function badRequest(code: Exclude<BadRequestCode, 'validation.failed'>): never {
  return raise({ ...common('Petición inválida'), status: 400, code });
}

export function notFound(): never {
  return raise({ ...common('No encontrado'), status: 404, code: 'common.not_found' });
}

export function schemaNotDeclared(): never {
  return raise({ ...common('Escalera territorial no declarada'), status: 404, code: 'geo.country.schema_not_declared' });
}

/** `403` reservado por el contrato (§8): el mock lo aplica con la matriz supuesta (`authorization.ts`). */
export function forbidden(): never {
  return raise({ ...common('Prohibido'), status: 403, code: 'auth.forbidden' });
}

export function preconditionFailed(): never {
  return raise({ ...common('La versión cambió'), status: 412, code: 'precondition.failed' }, 'concurrency.version_mismatch');
}

/** `428` `precondition.required`: la escritura no trae una versión en `If-Match` (API-MDM-005 §2). */
export function preconditionRequired(): never {
  return raise({ ...common('Falta la versión'), status: 428, code: 'precondition.required' });
}

export function serverError(): never {
  return raise({ ...common('Error inesperado'), status: 500, code: 'server.unexpected_error' });
}

/** `403` `service.activation.self_approval` (API-MDM-004 §3.2): aprueba o rechaza quien dio de alta o solicitó. */
export function selfApproval(): never {
  return raise({ ...common('La activación debe aprobarla otra persona'), status: 403, code: 'service.activation.self_approval' });
}

/** `409` `service.activation.requirements_unmet` con la extensión `unmetRequirements` (§6.2). */
export function requirementsUnmet(unmetRequirements: readonly ActivationRequirement[], usageKinds: readonly UsageKind[]): never {
  return raise({
    ...common('El servicio no cumple los requisitos de activación'),
    status: 409,
    code: 'service.activation.requirements_unmet',
    activation: { unmetRequirements, usageKinds },
  });
}

/** `413` `request.payload_too_large`: el archivo de una importación supera el máximo propuesto (API-MDM-003 §3.8). */
export function payloadTooLarge(): never {
  return raise({ ...common('El archivo es demasiado grande'), status: 413, code: 'request.payload_too_large' });
}

/** `415` `request.unsupported_media_type`: el archivo no es de un tipo admitido. */
export function unsupportedMediaType(): never {
  return raise({ ...common('Tipo de archivo no admitido'), status: 415, code: 'request.unsupported_media_type' });
}

/** `422` `logistics.dangerous_goods_import.file_invalid` (API-MDM-005 §3.9), con el motivo en `detail`. */
export function importFileInvalid(detail: string): never {
  return raise({ ...common('El archivo no se puede importar'), detail, status: 422, code: 'logistics.dangerous_goods_import.file_invalid' });
}

/** `422` `logistics.dangerous_goods_import.import_invalid` (§3.9, D-1070): DI-03 no aplicó nada; el informe por fila en `report`. */
export function importNotApplied(report: DangerousGoodsImportResult): never {
  return raise({ ...common('El libro no se importó'), status: 422, code: 'logistics.dangerous_goods_import.import_invalid', dangerousGoodsImportReport: report });
}

/** `409` `logistics.dangerous_goods_import.preview_stale` (§3.9): el libro o el catálogo cambiaron desde la previsualización. */
export function previewStale(): never {
  return raise({ ...common('La previsualización ya no vale'), status: 409, code: 'logistics.dangerous_goods_import.preview_stale' });
}
