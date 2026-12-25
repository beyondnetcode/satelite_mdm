import { ESTABLISHMENT_PURPOSE_CODES, type EstablishmentPurpose } from '@mdm/contracts';
import { Checkbox } from '@suite/ui';
import { useBusinessPartnerSupport } from '../../../../application/business-partner-support.ts';
import { findDefaultFor, withPurpose, type SiteRecord } from '../../../../domain/establishment-form.ts';
import { DIALOG_TEXTS as T, PURPOSE_LABELS } from '../texts.ts';
import type { SiteOwner } from './site-dialog-model.ts';

interface Props {
  readonly fieldId: string;
  readonly purposes: readonly EstablishmentPurpose[];
  readonly owner: SiteOwner;
  /** La sede que se edita, o `null` al abrir una. */
  readonly editing: SiteRecord | null;
  readonly pending: boolean;
  readonly error: string | undefined;
  readonly onChange: (purposes: readonly EstablishmentPurpose[]) => void;
}

/** Para qué sirve la dirección (D-074): los usos y, en cada uno, si es la sede de omisión (una activa por uso, `INV-PTY-36`). No se pinta en las sedes de un inquilino ni si el servidor aún no lo admite. */
export function PurposesField({ fieldId, purposes, owner, editing, pending, error, onChange }: Props) {
  const supported = useBusinessPartnerSupport();
  if (!owner.offersPurposes || !supported) return null;
  const errorId = `${fieldId}-error`;
  return (
    <fieldset aria-describedby={error === undefined ? undefined : errorId} className="flex flex-col">
      <legend className="pb-1 text-body-medium text-on-surface-variant">{T.purposesGroup}</legend>
      <p className="text-body-small text-on-surface-variant">{T.purposesHelp}</p>
      {ESTABLISHMENT_PURPOSE_CODES.map((code, index) => {
        const chosen = purposes.find((item) => item.purposeCode === code);
        const taken = findDefaultFor(owner.sites, code, editing?.id ?? null);
        return (
          <div key={code} className="flex flex-col">
            <Checkbox
              {...(index === 0 ? { fieldId } : {})}
              label={PURPOSE_LABELS[code]}
              checked={chosen !== undefined}
              readOnly={pending}
              onChange={(checked) => onChange(withPurpose(purposes, code, checked ? { isDefault: false } : null))}
            />
            {chosen !== undefined && (
              <div className="ps-8">
                <Checkbox
                  label={T.purposeDefault(PURPOSE_LABELS[code])}
                  checked={chosen.isDefault}
                  readOnly={pending}
                  {...(taken === undefined ? {} : { description: T.purposeTaken(taken.code) })}
                  onChange={(checked) => onChange(withPurpose(purposes, code, { isDefault: checked }))}
                />
              </div>
            )}
          </div>
        );
      })}
      {error !== undefined && (
        <p id={errorId} className="text-body-small text-error">
          {error}
        </p>
      )}
    </fieldset>
  );
}
