import { EXTERNAL_OBJECT_KINDS, normalizeExternalEntryCode, type ExternalObjectKind } from '@mdm/contracts';
import { Button, TextField, Checkbox } from '@suite/ui';
import { newEntryDraft, type EntryDraft, type EntryList } from '../../../domain/external-system-form.ts';
import { APPLIES_TO_LABELS, EXTERNAL_SYSTEM_DIALOG_TEXTS as T } from './texts.ts';

const NAME_MAX = 200;

/** Orden de lectura de «Se aplica a»: organización, rol, sede, servicio. */
const KIND_ORDER: Readonly<Record<ExternalObjectKind, number>> = { PARTY: 0, PARTY_ROLE: 1, ESTABLISHMENT: 2, SERVICE: 3 };

function toggled(current: readonly ExternalObjectKind[], kind: ExternalObjectKind, on: boolean): readonly ExternalObjectKind[] {
  return on ? [...current.filter((item) => item !== kind), kind] : current.filter((item) => item !== kind);
}

/** Textos por lista: instancias y tipos de objeto comparten el editor y cambian solo de nombre. */
const labelsOf = () =>
  ({
    instances: {
      legend: T.instancesLegend,
      help: T.instancesHelp,
      add: T.addInstance,
      code: T.instanceCode,
      name: T.instanceName,
      active: T.instanceActive,
      fixed: T.instanceFixed,
      remove: T.instanceRemove,
    },
    objectTypes: {
      legend: T.objectTypesLegend,
      help: T.objectTypesHelp,
      add: T.addObjectType,
      code: T.objectTypeCode,
      name: T.objectTypeName,
      active: T.objectTypeActive,
      fixed: T.objectTypeFixed,
      remove: T.objectTypeRemove,
    },
  }) as const;

interface Props {
  readonly list: EntryList;
  readonly entries: readonly EntryDraft[];
  /** Errores del formulario por clave (`instances.0.code`). */
  readonly errors: Readonly<Partial<Record<string, string>>>;
  readonly readOnly: boolean;
  /** Prefijo de los ids de campo: el resumen de errores los enlaza. */
  readonly idPrefix: string;
  /** Hay filas que ya existen: la nota explica que no se quitan. */
  readonly onChange: (next: readonly EntryDraft[], touched: string | null) => void;
  readonly onBlurField: (key: string) => void;
}

/**
 * Lista editable de instancias o de tipos de objeto de un sistema (C-10, C-11). Lo que ya existe tiene el código
 * fijo, se edita su nombre y se desactiva, pero no se quita (`external_system.entry_removed`); lo nuevo se puede quitar
 * antes de guardar. El código nuevo se normaliza al salir del campo.
 */
export function EntryListEditor({ list, entries, errors, readOnly, idPrefix, onChange, onBlurField }: Props) {
  const labels = labelsOf()[list];
  const id = (index: number, field: 'code' | 'name' | 'appliesTo') => `${idPrefix}-${list}.${index}.${field}`;
  const replace = (index: number, next: Partial<EntryDraft>, touched: string | null) => onChange(entries.map((entry, at) => (at === index ? { ...entry, ...next } : entry)), touched);
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="pb-1 text-title-small text-on-surface">{labels.legend}</legend>
      <p className="text-body-small text-on-surface-variant">{labels.help}</p>
      {entries.length === 0 && <p className="text-body-medium text-on-surface-variant">{T.noEntries}</p>}
      {entries.some((entry) => entry.existing) && <p className="text-body-small text-on-surface-variant">{T.fixedEntriesNote}</p>}
      {errors[list] !== undefined && (
        <p id={`${idPrefix}-${list}`} role="alert" className="text-body-medium text-error">
          {errors[list]}
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {entries.map((entry, index) => {
          const position = index + 1;
          return (
            <li key={entry.rowId} className="flex flex-col gap-1 rounded-md border border-outline-variant p-3">
              {entry.existing ? (
                <p className="text-body-large text-on-surface">{labels.fixed(entry.code)}</p>
              ) : (
                <TextField
                  fieldId={id(index, 'code')}
                  label={labels.code(position)}
                  required
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={50}
                  value={entry.code}
                  readOnly={readOnly}
                  error={errors[`${list}.${index}.code`]}
                  onChange={(event) => replace(index, { code: event.target.value }, `${list}.${index}.code`)}
                  onBlur={() => {
                    replace(index, { code: normalizeExternalEntryCode(entry.code) }, null);
                    onBlurField(`${list}.${index}.code`);
                  }}
                />
              )}
              <TextField
                fieldId={id(index, 'name')}
                label={labels.name(position)}
                required
                maxLength={NAME_MAX}
                value={entry.name}
                readOnly={readOnly}
                error={errors[`${list}.${index}.name`]}
                onChange={(event) => replace(index, { name: event.target.value }, `${list}.${index}.name`)}
                onBlur={() => onBlurField(`${list}.${index}.name`)}
              />
              <Checkbox label={labels.active(position)} checked={entry.isActive} readOnly={readOnly} onChange={(isActive) => replace(index, { isActive }, list === 'objectTypes' ? 'objectTypes' : null)} />
              {list === 'objectTypes' && (
                <fieldset className="flex flex-col gap-1">
                  <legend className="text-label-large text-on-surface">{T.appliesToLegend(position)}</legend>
                  <p className="text-body-small text-on-surface-variant">{T.appliesToHelp}</p>
                  {EXTERNAL_OBJECT_KINDS.toSorted((a, b) => KIND_ORDER[a] - KIND_ORDER[b]).map((kind) => (
                    <Checkbox
                      key={kind}
                      label={APPLIES_TO_LABELS[kind]}
                      checked={entry.appliesTo.includes(kind)}
                      readOnly={readOnly}
                      onChange={(on) => replace(index, { appliesTo: toggled(entry.appliesTo, kind, on) }, `${list}.${index}.appliesTo`)}
                    />
                  ))}
                  {errors[`${list}.${index}.appliesTo`] !== undefined && (
                    <p id={id(index, 'appliesTo')} role="alert" className="text-body-small text-error">
                      {errors[`${list}.${index}.appliesTo`]}
                    </p>
                  )}
                </fieldset>
              )}
              {!entry.existing && (
                <div>
                  <Button aria-label={labels.remove(position)} disabled={readOnly} onClick={() => onChange(entries.filter((_, at) => at !== index), null)}>
                    {T.removeNew}
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div>
        <Button disabled={readOnly} onClick={() => onChange([...entries, newEntryDraft()], null)}>
          {labels.add}
        </Button>
      </div>
    </fieldset>
  );
}
