import { CURRENCY_CODE_PATTERN, CURRENCY_NAME_MAX, CURRENCY_NUMERIC_CODE_PATTERN, type Currency, type CurrencyInput, type RegisterCurrencyRequest } from '@mdm/contracts';

/** Formulario de alta y edición de una moneda (RS-05 y RS-06, G-729). Anticipa las reglas del contrato; el servidor decide igualmente. */
export interface CurrencyDraft {
  /** Solo en el alta: después no cambia. */
  readonly code: string;
  readonly name: string;
  readonly numericCode: string;
  /** `''` mientras no se elige. */
  readonly minorUnits: string;
}

/** En el orden del formulario, que es el del resumen de errores. */
export const CURRENCY_FIELDS = ['code', 'name', 'numericCode', 'minorUnits'] as const satisfies ReadonlyArray<keyof CurrencyDraft>;
export type CurrencyField = (typeof CURRENCY_FIELDS)[number];

export type CurrencyIssue = 'required' | 'format' | 'too_long' | 'taken';

export const normalizeCurrencyCode = (code: string): string => code.trim().toUpperCase();

export const draftOfCurrency = (currency: Currency | null): CurrencyDraft =>
  currency === null
    ? { code: '', name: '', numericCode: '', minorUnits: '' }
    : { code: currency.code, name: currency.name, numericCode: currency.numericCode, minorUnits: String(currency.minorUnits) };

function codeIssue(value: string, pattern: RegExp, taken: readonly string[]): CurrencyIssue | undefined {
  if (value === '') return 'required';
  if (!pattern.test(value)) return 'format';
  return taken.includes(value) ? 'taken' : undefined;
}

function nameIssue(name: string): CurrencyIssue | undefined {
  if (name === '') return 'required';
  return name.length > CURRENCY_NAME_MAX ? 'too_long' : undefined;
}

/** `current` nulo es un alta. `all` trae también las desactivadas: sus códigos no se reutilizan. */
export function currencyIssues(draft: CurrencyDraft, current: Currency | null, all: readonly Currency[]): Partial<Record<CurrencyField, CurrencyIssue>> {
  const others = all.filter((item) => item.code !== current?.code);
  const found: Record<CurrencyField, CurrencyIssue | undefined> = {
    code: current === null ? codeIssue(normalizeCurrencyCode(draft.code), CURRENCY_CODE_PATTERN, others.map((item) => item.code)) : undefined,
    name: nameIssue(draft.name.trim()),
    numericCode: codeIssue(draft.numericCode.trim(), CURRENCY_NUMERIC_CODE_PATTERN, others.map((item) => item.numericCode)),
    minorUnits: draft.minorUnits === '' ? 'required' : undefined,
  };
  return Object.fromEntries(Object.entries(found).filter(([, issue]) => issue !== undefined));
}

export const toCurrencyInput = (draft: CurrencyDraft): CurrencyInput => ({
  numericCode: draft.numericCode.trim(),
  name: draft.name.trim(),
  minorUnits: Number(draft.minorUnits),
});

export const toRegisterCurrencyRequest = (draft: CurrencyDraft): RegisterCurrencyRequest => ({ code: normalizeCurrencyCode(draft.code), ...toCurrencyInput(draft) });

export const isCurrencyDraftDirty = (initial: CurrencyDraft, draft: CurrencyDraft): boolean => CURRENCY_FIELDS.some((field) => initial[field] !== draft[field]);
