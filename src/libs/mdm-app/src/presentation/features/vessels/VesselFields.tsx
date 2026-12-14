import { hasProblemCode, type MdmErrorCode, type Vessel } from '@mdm/contracts';
import { InlineNotice, TextField } from '@suite/ui';
import { useId } from 'react';
import { type VesselProductCache } from '../../../application/vessel-product-queries.ts';
import { VESSEL_FIELDS, type VesselDraft, type VesselField, type VesselIssues } from '../../../domain/vessel-product-form.ts';
import { CountrySelect } from '../../common/CountrySelect.tsx';
import { problemSentence } from '../../common/problem-text.ts';
import { ShippingLinePicker, shippingLineLabel } from './ShippingLinePicker.tsx';
import { VESSEL_FORM_TEXTS as F, vesselIssueText } from './texts.ts';

/* Campos de la nave y sus mensajes, comunes a «Nueva nave», «Editar» y «Corregir el IMO» (G-1867). */

export type FieldErrors = Partial<Record<VesselField, string>>;
/** Errores de «Corregir el IMO»; `undefined` borra el de un campo al escribir. */
export type CorrectionErrors = Partial<Record<'imoNumber' | 'reason', string | undefined>>;

export function messagesOf(issues: VesselIssues): FieldErrors {
  const errors: FieldErrors = {};
  for (const field of VESSEL_FIELDS) {
    const issue = issues[field];
    if (issue !== undefined) errors[field] = vesselIssueText(field, issue);
  }
  return errors;
}

export function useFieldIds(): Readonly<Record<VesselField, string>> {
  const base = useId();
  return { imoNumber: `${base}-imo`, name: `${base}-name`, flag: `${base}-flag`, shippingLine: `${base}-line`, callSign: `${base}-call-sign`, mmsi: `${base}-mmsi` };
}

export function summaryOf(errors: FieldErrors, ids: Readonly<Record<VesselField, string>>) {
  return VESSEL_FIELDS.flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: ids[field], message }];
  });
}

/** El campo al que pertenece cada rechazo del servidor (§3.12): se muestra junto a él, sin cerrar ni perder lo escrito. */
const FIELD_OF: ReadonlyArray<readonly [MdmErrorCode, VesselField]> = [
  ['logistics.vessel.imo_invalid', 'imoNumber'],
  ['logistics.vessel.imo_not_unique', 'imoNumber'],
  ['logistics.vessel.imo_immutable', 'imoNumber'],
  ['logistics.vessel.flag_unknown', 'flag'],
  ['logistics.vessel.shipping_line_unknown', 'shippingLine'],
  ['logistics.vessel.shipping_line_not_eligible', 'shippingLine'],
  ['logistics.vessel.call_sign_invalid', 'callSign'],
  ['logistics.vessel.mmsi_invalid', 'mmsi'],
];

/** El rechazo del servidor que pertenece a un campo, con su texto; `null` si no es de ninguno. */
export function vesselFieldRejection(error: unknown): FieldErrors | null {
  const field = FIELD_OF.find(([code]) => hasProblemCode(error, code))?.[1];
  return field === undefined ? null : { [field]: problemSentence(error) };
}

interface FieldsProps {
  readonly draft: VesselDraft;
  readonly errors: FieldErrors;
  readonly ids: Readonly<Record<VesselField, string>>;
  readonly busy: boolean;
  readonly onChange: (next: VesselDraft, field: VesselField) => void;
  /** Al editar: la naviera guardada, si ya no es elegible (`shippingLine.isEligible` de la nave). */
  readonly ineligibleLine?: Vessel['shippingLine'] | null;
}

/** Nombre, bandera, naviera, distintivo y MMSI: comunes al alta y la edición. */
export function VesselFields({ draft, errors, ids, busy, onChange, ineligibleLine = null }: FieldsProps) {
  // La naviera guardada no es elegible y sigue elegida: se avisa debajo del campo hasta que se elija otra (las que ofrece la lista
  // siempre lo son).
  const stillIneligible = ineligibleLine !== null && draft.shippingLine?.partyId === ineligibleLine.partyId;
  return (
    <>
      <TextField fieldId={ids.name} label={F.name} required value={draft.name} maxLength={120} readOnly={busy} error={errors.name} onChange={(event) => onChange({ ...draft, name: event.target.value }, 'name')} />
      <CountrySelect fieldId={ids.flag} label={F.flag} required value={draft.flagCountryCode} readOnly={busy} error={errors.flag} onChange={(code) => onChange({ ...draft, flagCountryCode: code }, 'flag')} />
      <ShippingLinePicker fieldId={ids.shippingLine} picked={draft.shippingLine} required readOnly={busy} error={errors.shippingLine} onPick={(line) => onChange({ ...draft, shippingLine: line }, 'shippingLine')} />
      {stillIneligible && <InlineNotice severity="warning" title={F.lineNotEligible(shippingLineLabel(ineligibleLine))} />}
      <TextField
        fieldId={ids.callSign}
        label={F.callSign}
        value={draft.callSign}
        maxLength={10}
        autoComplete="off"
        spellCheck={false}
        readOnly={busy}
        help={F.callSignHelp}
        error={errors.callSign}
        onChange={(event) => onChange({ ...draft, callSign: event.target.value.toUpperCase() }, 'callSign')}
      />
      <TextField
        fieldId={ids.mmsi}
        label={F.mmsi}
        value={draft.mmsi}
        maxLength={9}
        inputMode="numeric"
        autoComplete="off"
        readOnly={busy}
        help={F.mmsiHelp}
        error={errors.mmsi}
        onChange={(event) => onChange({ ...draft, mmsi: event.target.value.replace(/\D/g, '') }, 'mmsi')}
      />
    </>
  );
}


export interface EditProps {
  readonly item: Vessel;
  readonly cache: VesselProductCache;
  readonly onClose: () => void;
}
