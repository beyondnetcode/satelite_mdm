import type { CodeScheme } from '@mdm/contracts';
import { ErrorSummary, LoadError, SearchBar, SelectField, TextField } from '@suite/ui';
import { useId } from 'react';
import type { SubmitState } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { fieldSummary, type Draft, type Field, type FieldErrors } from './new-place-form.ts';

/* Campos y avisos del formulario «Nuevo lugar» (G-1867). */

/**
 * Búsqueda del lugar superior con la `SearchBar` de la suite, anidada en el formulario del alta: Intro busca sin
 * enviarlo. Busca desde dos letras; los candidatos salen en «Lugar superior».
 */
function ParentSearch({ onSearch }: { readonly onSearch: (term: string) => void }) {
  const helpId = useId();
  return (
    <div className="flex flex-col gap-1">
      <SearchBar nested height={48} label="Buscar país o división" value="" maxLength={100} describedBy={helpId} onSearch={onSearch} />
      <p id={helpId} className="px-4 text-body-small text-on-surface-variant">
        Escribe al menos dos letras y pulsa Intro; afina la búsqueda si aparecen demasiados resultados.
      </p>
    </div>
  );
}

function PlaceLoadErrorNotice({
  error,
  onRetry,
}: {
  readonly error: Error | null;
  readonly onRetry: () => void;
}) {
  if (error === null) return null;
  return (
    <LoadError
      subject="los datos necesarios para registrar un lugar"
      error={error}
      onRetry={onRetry}
    />
  );
}

export function PlaceFormNotices({
  state,
  errors,
  formId,
  error,
  onRetry,
}: {
  readonly state: SubmitState;
  readonly errors: FieldErrors;
  readonly formId: string;
  readonly error: Error | null;
  readonly onRetry: () => void;
}) {
  return (
    <>
      <WriteNotice state={state} />
      <ErrorSummary
        errors={state.kind === 'invalid' ? fieldSummary(errors, (field) => `${formId}-${field}`) : []}
        attempt={state.kind === 'invalid' ? state.attempt : 0}
      />
      <PlaceLoadErrorNotice error={error} onRetry={onRetry} />
    </>
  );
}

interface NewPlaceFieldsProps {
  readonly formId: string;
  readonly draft: Draft;
  readonly errors: FieldErrors;
  readonly parentOptions: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  readonly levelLabel: string;
  readonly levelHelp: string | undefined;
  readonly scheme: CodeScheme | undefined;
  readonly codeHelp: string;
  readonly onChange: (field: Field, value: string) => void;
  readonly onParentChange: (parentId: string) => void;
  readonly onParentSearch: (term: string) => void;
}

export function NewPlaceFields({
  formId,
  draft,
  errors,
  parentOptions,
  levelLabel,
  levelHelp,
  scheme,
  codeHelp,
  onChange,
  onParentChange,
  onParentSearch,
}: NewPlaceFieldsProps) {
  const idOf = (field: Field) => `${formId}-${field}`;
  return (
    <>
      <ParentSearch onSearch={onParentSearch} />
      <SelectField
        label="Tipo de ubicación"
        required
        value={draft.type}
        options={[
          { id: 'AdministrativeDivision', name: 'División administrativa' },
          { id: 'Locality', name: 'Localidad' },
        ]}
        onChange={(event) => onChange('type', event.target.value)}
      />
      <SelectField
        label="Lugar superior"
        required
        fieldId={idOf('parentId')}
        value={draft.parentId}
        error={errors.parentId}
        help="Elige un resultado vigente. Para agregar cualquier ubicación, búscala arriba por nombre."
        options={parentOptions}
        onChange={(event) => onParentChange(event.target.value)}
      />
      <TextField label="Nivel territorial" value={levelLabel} readOnly help={levelHelp} />
      <TextField
        label="Nombre oficial"
        required
        fieldId={idOf('officialName')}
        value={draft.officialName}
        maxLength={200}
        error={errors.officialName}
        onChange={(event) => onChange('officialName', event.target.value)}
        data-autofocus
      />
      {draft.type === 'AdministrativeDivision' ? (
        <TextField
          label={`Código canónico${scheme === undefined ? '' : ` · ${scheme.name}`}`}
          required
          fieldId={idOf('code')}
          value={draft.code}
          maxLength={scheme?.maxLength ?? 35}
          error={errors.code}
          help={codeHelp}
          onChange={(event) => onChange('code', event.target.value)}
        />
      ) : (
        <p className="text-body-small text-on-surface-variant">
          La localidad no hereda el UBIGEO de su ubicación superior.
        </p>
      )}
    </>
  );
}
