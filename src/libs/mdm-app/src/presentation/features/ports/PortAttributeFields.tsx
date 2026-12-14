import { UNECE_STATUSES, type TradeFunction, type UneceStatus } from '@mdm/contracts';
import { Checkbox, DateField, SelectField, TextAreaField, TextField } from '@suite/ui';
import { useId } from 'react';
import { PORT_FUNCTION_CHOICES, PORT_REASON_MAX, toggleFunction, willBeUsable, type PortField, type PortIssues } from '../../../domain/port-form.ts';
import { FUNCTION_NAME, PORT_FORM_TEXTS as F, UNECE_STATUS_NAME } from './texts.ts';

/* Campos de atributos del puerto y sus mensajes, comunes al alta y a la edición (G-1867). */

export type FieldErrors = Partial<Record<PortField, string>>;

export const STATUS_OPTIONS = UNECE_STATUSES.map((item) => ({ id: item, name: `${item} · ${UNECE_STATUS_NAME[item]}` }));
export const FIELD_ORDER: readonly PortField[] = ['countryCode', 'locationPart', 'officialName', 'parentId', 'functions', 'uneceStatus', 'uneceStatusDate', 'iataCode', 'reason'];

export function messagesOf(issues: PortIssues, reasonRequired: string = F.issues.reason.required): FieldErrors {
  const errors: FieldErrors = {};
  for (const field of FIELD_ORDER) {
    const issue = issues[field];
    if (issue === undefined) continue;
    const texts: Partial<Record<string, string>> = F.issues[field];
    errors[field] = field === 'reason' && issue === 'required' ? reasonRequired : (texts[issue] ?? F.issues.reason.required);
  }
  return errors;
}

export function summaryOf(errors: FieldErrors, ids: Readonly<Record<PortField, string>>) {
  return FIELD_ORDER.flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: ids[field], message }];
  });
}

/** Ids de los campos, para que el resumen de errores lleve a cada uno. */
export function useFieldIds(): Readonly<Record<PortField, string>> {
  const base = useId();
  // Aserción justificada: `FIELD_ORDER` enumera todos los `PortField`, así que el objeto tiene una clave por campo;
  // `Object.fromEntries` no conserva ese tipo.
  return Object.fromEntries(FIELD_ORDER.map((field) => [field, `${base}-${field}`])) as Readonly<Record<PortField, string>>;
}

interface AttributeFieldsProps {
  readonly ids: Readonly<Record<PortField, string>>;
  readonly errors: FieldErrors;
  readonly functions: readonly TradeFunction[];
  readonly uneceStatus: UneceStatus | null;
  readonly uneceStatusDate: string;
  readonly iataCode: string;
  readonly reason: string;
  readonly reasonHelp: string;
  readonly readOnly: boolean;
  readonly dateRequired: boolean;
  readonly onChange: (change: Partial<Pick<AttributeFieldsProps, 'functions' | 'uneceStatus' | 'uneceStatusDate' | 'iataCode' | 'reason'>>, field: PortField) => void;
}

/** Funciones, estado UNECE con su fecha, IATA y motivo: comunes al alta (TL-02) y a la corrección (TL-04). */
export function AttributeFields({ ids, errors, functions, uneceStatus, uneceStatusDate, iataCode, reason, reasonHelp, readOnly, dateRequired, onChange }: AttributeFieldsProps) {
  const usable = willBeUsable(uneceStatus, functions);
  return (
    <>
      <fieldset className="flex flex-col gap-1" aria-describedby={errors.functions === undefined ? undefined : `${ids.functions}-error`}>
        <legend className="text-title-small text-on-surface">
          {F.functions}
          <span aria-hidden="true"> *</span>
        </legend>
        <div className="grid gap-x-4 medium:grid-cols-2">
          {PORT_FUNCTION_CHOICES.map((item, index) => (
            <Checkbox
              key={item}
              {...(index === 0 ? { fieldId: ids.functions } : {})}
              label={FUNCTION_NAME[item]}
              checked={functions.includes(item)}
              readOnly={readOnly}
              onChange={() => onChange({ functions: toggleFunction(functions, item) }, 'functions')}
            />
          ))}
        </div>
        {errors.functions !== undefined && (
          <p id={`${ids.functions}-error`} className="text-body-small text-error">
            {errors.functions}
          </p>
        )}
      </fieldset>
      <SelectField
        fieldId={ids.uneceStatus}
        label={F.uneceStatus}
        required
        options={STATUS_OPTIONS}
        value={uneceStatus ?? ''}
        disabled={readOnly}
        error={errors.uneceStatus}
        help={uneceStatus === null ? undefined : usable ? F.usableYes : F.usableNo}
        onChange={(event) => onChange({ uneceStatus: UNECE_STATUSES.find((item) => item === event.target.value) ?? null }, 'uneceStatus')}
      />
      <DateField fieldId={ids.uneceStatusDate} label={F.uneceStatusDate} required={dateRequired} value={uneceStatusDate} error={errors.uneceStatusDate} onValueChange={(value) => onChange({ uneceStatusDate: value }, 'uneceStatusDate')} />
      <TextField
        fieldId={ids.iataCode}
        label={F.iata}
        help={F.iataHelp}
        value={iataCode}
        maxLength={3}
        autoComplete="off"
        readOnly={readOnly}
        error={errors.iataCode}
        onChange={(event) => onChange({ iataCode: event.target.value.toUpperCase() }, 'iataCode')}
      />
      <TextAreaField
        fieldId={ids.reason}
        label={F.reason}
        required
        help={reasonHelp}
        value={reason}
        max={PORT_REASON_MAX}
        currentValue={reason}
        readOnly={readOnly}
        error={errors.reason}
        onChange={(event) => onChange({ reason: event.target.value }, 'reason')}
      />
    </>
  );
}
