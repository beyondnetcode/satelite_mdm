import { TextAreaField, TextField } from '@suite/ui';
import type { DraftForm } from './use-draft-form.ts';

/** Topes de los catálogos de Partes y Configuración (API-MDM-001): código 50, nombre 200 y descripción 500. */
const CODE_MAX = 50;
const NAME_MAX = 200;
const DESCRIPTION_MAX = 500;

interface CodeTexts {
  readonly code: string;
  readonly codeHelp: string;
  readonly codePreview: (code: string) => string;
  readonly codeFixed: (code: string) => string;
}

interface CodeInputProps<D, Fd extends string> {
  readonly form: DraftForm<D, Fd | 'code'>;
  readonly pending: boolean;
  /** Forma canónica del código: se muestra mientras se escribe y se aplica al salir del campo. */
  readonly normalize: (code: string) => string;
  readonly texts: CodeTexts;
  /** Primer campo del alta: recibe el foco al abrir. */
  readonly focusFirst: boolean;
}

/** «Código» en el alta: se normaliza al salir del campo (y después es inmutable). */
export function CatalogCodeInput<D extends { readonly code: string }, Fd extends string>({ form, pending, normalize, texts, focusFirst }: CodeInputProps<D, Fd>) {
  const { draft, errors } = form;
  const normalized = normalize(draft.code);
  return (
    <TextField
      fieldId={form.id('code')}
      {...(focusFirst ? { 'data-autofocus': '' } : {})}
      label={texts.code}
      required
      autoCapitalize="characters"
      spellCheck={false}
      value={draft.code}
      maxLength={CODE_MAX}
      readOnly={pending}
      help={normalized !== '' && normalized !== draft.code ? texts.codePreview(normalized) : texts.codeHelp}
      error={errors.code}
      // Aserción justificada: `code` es un campo de `D`; TypeScript no sabe que `Partial<D>` lo admite.
      onChange={(event) => form.change({ code: event.target.value } as Partial<D>, 'code')}
      onBlur={() => {
        form.setDraft((previous) => ({ ...previous, code: normalize(previous.code) }));
        form.blur('code');
      }}
    />
  );
}

/** «Código»: el campo en el alta (con el foco inicial) y, al editar (`fixed`), el código como texto. */
export function CatalogCodeField<D extends { readonly code: string }, Fd extends string>({ fixed, ...props }: Omit<CodeInputProps<D, Fd>, 'focusFirst'> & { readonly fixed: string | null }) {
  if (fixed !== null) return <p className="text-body-large text-on-surface">{props.texts.codeFixed(fixed)}</p>;
  return <CatalogCodeInput {...props} focusFirst />;
}

/** «Nombre»: obligatorio, hasta 200; al editar recibe el foco inicial. */
export function CatalogNameField<D extends { readonly name: string }, Fd extends string>({ form, pending, label, editing }: { readonly form: DraftForm<D, Fd | 'name'>; readonly pending: boolean; readonly label: string; readonly editing: boolean }) {
  return (
    <TextField
      fieldId={form.id('name')}
      {...(editing ? { 'data-autofocus': '' } : {})}
      label={label}
      required
      value={form.draft.name}
      maxLength={NAME_MAX}
      readOnly={pending}
      error={form.errors.name}
      // Aserción justificada: como en `CatalogCodeInput`, con `name`.
      onChange={(event) => form.change({ name: event.target.value } as Partial<D>, 'name')}
      onBlur={() => form.blur('name')}
    />
  );
}

/** «Descripción»: opcional, hasta 500, con el contador. */
export function CatalogDescriptionField<D extends { readonly description: string }, Fd extends string>({ form, pending, label }: { readonly form: DraftForm<D, Fd | 'description'>; readonly pending: boolean; readonly label: string }) {
  return (
    <TextAreaField
      fieldId={form.id('description')}
      label={label}
      value={form.draft.description}
      max={DESCRIPTION_MAX}
      currentValue={form.draft.description}
      readOnly={pending}
      error={form.errors.description}
      // Aserción justificada: como en `CatalogCodeInput`, con `description`.
      onChange={(event) => form.change({ description: event.target.value } as Partial<D>, 'description')}
    />
  );
}
