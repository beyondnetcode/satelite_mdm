/**
 * El Result que devuelve MDM cuando es el sistema del tenant quien pregunta (la API en línea y la consulta de cambios). Siempre dice si
 * salió bien (`isSuccess`) y con qué código (`code`), sin contradecir los ADR aceptados: el estado HTTP no cambia, la lista conserva
 * `items`, `nextCursor` y `hasMore` (ADR-0261 D5) y el error es Problem Details, `application/problem+json` (ADR-0281), que admite
 * campos propios. Los códigos son los del contrato de MDM, salvo `quota.exceeded`, que es propuesto.
 */
export const RESULT_OK = 'ok';

export const RESULT_ERRORS = ['auth.unauthenticated', 'auth.forbidden', 'validation.limit_out_of_range', 'quota.exceeded', 'server.unexpected_error'] as const;
export type ResultError = (typeof RESULT_ERRORS)[number];

export interface BrokenRule {
  readonly property: string;
  readonly code: string;
  readonly message: string;
}

export interface SuccessResult {
  readonly isSuccess: true;
  readonly code: typeof RESULT_OK;
  readonly transactionId: string;
  readonly items: readonly object[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

export interface FailureResult {
  readonly isSuccess: false;
  readonly code: ResultError;
  readonly transactionId: string;
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail: string;
  readonly brokenRules: readonly BrokenRule[];
}

/** De muestra, con la forma del contrato (`TX-AAAA-XXXXXXXX`): es lo que se cita a soporte. */
const TRANSACTION_ID = 'TX-2026-7K3M9Q2X';

const FAILURES: Readonly<Record<ResultError, Pick<FailureResult, 'status' | 'title' | 'detail' | 'brokenRules'>>> = {
  'auth.unauthenticated': { status: 401, title: 'No autenticado', detail: 'El token falta, no es válido o caducó.', brokenRules: [] },
  'auth.forbidden': { status: 403, title: 'Prohibido', detail: 'Esta conexión no tiene acceso a lo que pide.', brokenRules: [] },
  'validation.limit_out_of_range': {
    status: 422,
    title: 'Valor no admisible',
    detail: 'La consulta tiene un valor que no se admite.',
    brokenRules: [{ property: 'limit', code: 'validation.limit_out_of_range', message: 'Pide entre 1 y 200 registros por página.' }],
  },
  'quota.exceeded': { status: 429, title: 'Cuota agotada', detail: 'La conexión superó sus peticiones permitidas.', brokenRules: [] },
  'server.unexpected_error': { status: 500, title: 'Error inesperado', detail: 'MDM no pudo responder.', brokenRules: [] },
};

export const errorStatus = (code: ResultError): number => FAILURES[code].status;

export function successResult(items: readonly object[]): SuccessResult {
  return { isSuccess: true, code: RESULT_OK, transactionId: TRANSACTION_ID, items, nextCursor: null, hasMore: false };
}

export function failureResult(code: ResultError): FailureResult {
  const { status, title, detail, brokenRules } = FAILURES[code];
  return { isSuccess: false, code, transactionId: TRANSACTION_ID, type: `/problems/${code.replaceAll(/[._]/g, '-')}`, title, status, detail, brokenRules };
}
