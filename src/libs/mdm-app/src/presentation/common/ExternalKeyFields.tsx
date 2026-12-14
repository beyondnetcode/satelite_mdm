import { activeEntries, applicableObjectTypes, findExternalSystem, hasProblemCode, problemFrom, type ExternalObjectKind, type ExternalSystem, type ExternalSystemEntry } from '@mdm/contracts';
import { SelectField, type SelectOption } from '@suite/ui';
import { chooseSystem, declaresInstances, selectableSystems, type ChoiceField, type ExternalKeyChoice } from '../../domain/reference-form.ts';
import { EXTERNAL_KEY_TEXTS as T } from './external-key-texts.ts';

const SYSTEM_FIELD_CODES = ['external_reference.system_unknown', 'external_reference.system_inactive'] as const;
const INSTANCE_FIELD_CODES = ['external_reference.instance_required', 'external_reference.instance_unknown', 'external_reference.instance_inactive'] as const;
const TYPE_FIELD_CODES = ['external_reference.object_type_unknown', 'external_reference.object_type_inactive', 'external_reference.object_type_not_applicable'] as const;

/** Campo del selector al que pertenece un `422` de la regla única de la referencia externa (§3.7); `null` si no es de ella. */
export function externalKeyProblemField(error: unknown): ChoiceField | null {
  if (problemFrom(error) === null) return null;
  if (SYSTEM_FIELD_CODES.some((code) => hasProblemCode(error, code))) return 'systemCode';
  if (INSTANCE_FIELD_CODES.some((code) => hasProblemCode(error, code))) return 'systemInstance';
  if (TYPE_FIELD_CODES.some((code) => hasProblemCode(error, code))) return 'externalObjectType';
  return null;
}

function options(entries: readonly ExternalSystemEntry[]): readonly SelectOption[] {
  return activeEntries(entries).map((entry) => ({ id: entry.code, name: T.option(entry.name, entry.code) }));
}

interface Props {
  readonly systems: readonly ExternalSystem[];
  /** El objeto de MDM que se vincula: el selector de tipo de objeto ofrece solo los que se le aplican (0.13.0). */
  readonly target: ExternalObjectKind;
  readonly choice: ExternalKeyChoice;
  readonly errors: Partial<Record<ChoiceField, string>>;
  readonly readOnly: boolean;
  /** Prefijo de los ids de campo: el resumen de errores los enlaza. */
  readonly idPrefix: string;
  /** El primer selector recibe el foco inicial de la hoja. */
  readonly initialFocus?: boolean;
  readonly onChange: (next: ExternalKeyChoice, field: ChoiceField) => void;
}

/**
 * Sistema → Instancia → Tipo de objeto (G-564): tres `<select>` encadenados con los nombres en español del catálogo y
 * solo lo activo. Elegir el sistema reinicia lo que depende de él; la instancia solo aparece si el sistema las
 * declara (la regla es obligatoria entonces, §3.7). Mientras se envía no cambian, pero conservan el foco.
 */
export function ExternalKeyFields({ systems, target, choice, errors, readOnly, idPrefix, initialFocus = false, onChange }: Props) {
  const system = findExternalSystem(systems, choice.systemCode);
  const withInstances = declaresInstances(systems, choice.systemCode);
  const id = (field: ChoiceField) => `${idPrefix}-${field}`;
  return (
    <>
      <SelectField
        fieldId={id('systemCode')}
        {...(initialFocus ? { 'data-autofocus': '' } : {})}
        label={T.systemCode}
        help={T.systemCodeHelp}
        emptyText={T.systemEmpty}
        required
        options={selectableSystems(systems).map((item) => ({ id: item.code, name: T.option(item.name, item.code) }))}
        value={choice.systemCode}
        error={errors.systemCode}
        onChange={(event) => {
          if (!readOnly) onChange(chooseSystem(systems, event.target.value, target), 'systemCode');
        }}
      />
      {withInstances && system !== undefined && (
        <SelectField
          fieldId={id('systemInstance')}
            label={T.systemInstance}
          help={T.systemInstanceHelp}
          emptyText={T.systemInstanceEmpty}
          required
          options={options(system.instances)}
          value={choice.systemInstance}
          error={errors.systemInstance}
          onChange={(event) => {
            if (!readOnly) onChange({ ...choice, systemInstance: event.target.value }, 'systemInstance');
          }}
        />
      )}
      <SelectField
        fieldId={id('externalObjectType')}
        label={T.externalObjectType}
        help={T.externalObjectTypeHelp[target]}
        emptyText={T.externalObjectTypeEmpty}
        required
        options={system === undefined ? [] : options(applicableObjectTypes(system, target))}
        value={choice.externalObjectType}
        error={errors.externalObjectType}
        onChange={(event) => {
          if (!readOnly) onChange({ ...choice, externalObjectType: event.target.value }, 'externalObjectType');
        }}
      />
    </>
  );
}
