import { normalizeLogisticsCode } from '@mdm/contracts';
import { ErrorSummary, TextField } from '@suite/ui';
import type { ReactNode } from 'react';
import { LOGISTICS_NAME_UI_MAX } from '../../../domain/logistics-catalog.ts';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import type { ProblemContext } from '../../common/problem-text.ts';
import { ActiveSwitchField, PeriodFields } from './ActiveAndPeriod.tsx';
import { CATALOG_FORM_TEXTS as F } from './catalog-texts.ts';
import type { CatalogForm } from './use-catalog-form.ts';

interface CodeNameDraft {
  readonly code: string;
  readonly name: string;
}

/**
 * «Código» de un catálogo pequeño (RC-02): solo en el alta —se normaliza al salir del campo y después es inmutable, así
 * que al editar se muestra como texto—.
 */
export function CodeField<D extends { readonly code: string }, Fd extends string>({ form, item }: { readonly form: CatalogForm<D, Fd | 'code'>; readonly item: { readonly code: string } | null }) {
  const { draft, errors, submit } = form;
  const normalized = normalizeLogisticsCode(draft.code);
  if (item !== null) return <p className="text-body-large text-on-surface">{F.codeFixed(item.code)}</p>;
  return (
    <TextField
      fieldId={form.id('code')}
      data-autofocus=""
      label={F.code}
      required
      autoCapitalize="characters"
      spellCheck={false}
      value={draft.code}
      maxLength={20}
      readOnly={submit.pending}
      help={normalized !== '' && normalized !== draft.code ? F.codePreview(normalized) : F.codeHelp}
      error={errors.code}
      // Aserción justificada: `code` es un campo de `D`; TypeScript no sabe que `Partial<D>` lo admite.
      onChange={(event) => form.change({ code: event.target.value } as Partial<D>, 'code')}
      onBlur={form.blurCode}
    />
  );
}

interface NameFieldProps<D, Fd extends string> {
  readonly form: CatalogForm<D, Fd | 'name'>;
  readonly item: { readonly code: string } | null;
  /** Largo máximo; por defecto el de la interfaz (SU-CEX-04). */
  readonly maxLength?: number;
}

/** «Nombre» de un catálogo pequeño (RC-03): con tildes, de 1 a 100 salvo otro tope; al editar recibe el foco inicial. */
export function NameField<D extends { readonly name: string }, Fd extends string>({ form, item, maxLength = LOGISTICS_NAME_UI_MAX }: NameFieldProps<D, Fd>) {
  const { draft, errors, submit } = form;
  return (
    <TextField
      fieldId={form.id('name')}
      {...(item === null ? {} : { 'data-autofocus': '' })}
      label={F.name}
      required
      value={draft.name}
      maxLength={maxLength}
      readOnly={submit.pending}
      help={F.nameHelp}
      error={errors.name}
      // Aserción justificada: como en `CodeField`, con `name`.
      onChange={(event) => form.change({ name: event.target.value } as Partial<D>, 'name')}
      onBlur={() => form.blur('name')}
    />
  );
}

/** «Código» y «Nombre» seguidos, como los lleva casi todo catálogo pequeño. */
export function CodeAndNameFields<D extends CodeNameDraft, Fd extends string>({ form, item }: { readonly form: CatalogForm<D, Fd | 'code' | 'name'>; readonly item: { readonly code: string } | null }) {
  return (
    <>
      <CodeField form={form} item={item} />
      <NameField form={form} item={item} />
    </>
  );
}

/** Lo que queda fijo al activar (D-1062), dicho antes de guardar: solo si aún no está fijo y «Activo» está encendido. */
export function WillFixNotice({ locked, active, text }: { readonly locked: boolean; readonly active: boolean; readonly text: string }) {
  if (locked || !active) return null;
  return <p className="text-body-medium text-on-surface-variant">{text}</p>;
}

interface PeriodDraft {
  readonly validFrom: string;
  readonly validTo: string;
}

/**
 * «Activo» y «Periodo (opcional)» de un catálogo logístico (D-1062): el mismo componente en todos. El interruptor viaja en
 * el cuerpo del guardado (atómico) y el periodo, con «Definir periodo de vigencia». `notice` explica la regla propia del
 * catálogo antes de guardar (p. ej. «al activarlo, Refrigerado queda fijo»).
 */
export function StatusAndPeriodFields<D extends PeriodDraft, Fd extends string>({ form, notice }: { readonly form: CatalogForm<D, Fd | 'validFrom' | 'validTo'>; readonly notice?: ReactNode }) {
  const { draft, errors } = form;
  return (
    <>
      <ActiveSwitchField status={form.status} pending={form.submit.pending} notice={notice} />
      <PeriodFields
        ids={{ from: form.id('validFrom'), to: form.id('validTo') }}
        value={{ from: draft.validFrom, to: draft.validTo }}
        errors={{ from: errors.validFrom, to: errors.validTo }}
        // Aserción justificada: `validFrom` y `validTo` son campos de `D` (PeriodDraft).
        onFrom={(value) => form.change({ validFrom: value } as Partial<D>, 'validFrom')}
        onTo={(value) => form.change({ validTo: value } as Partial<D>, 'validTo')}
      />
    </>
  );
}

interface SheetProps<D, Fd extends string> {
  readonly form: CatalogForm<D, Fd>;
  readonly title: string;
  readonly conflictText: string;
  readonly notFoundSubject: NonNullable<ProblemContext['notFoundSubject']>;
  readonly onClose: () => void;
  /** Texto del botón cuando no es «Crear» ni «Guardar» (p. ej. «Confirmar y guardar»). */
  readonly submitLabel?: string;
  /** Aviso propio del catálogo, tras el resumen de errores (p. ej. el efecto de cambiar el eje, SU-CEX-07). */
  readonly notice?: ReactNode;
  readonly children: ReactNode;
}

/**
 * Hoja del formulario (diálogo a pantalla completa en `compact`, hoja lateral desde `medium`, UX-MDM-005 §5.6) con el
 * aviso del último envío (D-CEX-15 ante `412`, `403` sin cerrar) y el resumen de errores enfocado.
 */
export function CatalogFormSheet<D, Fd extends string>({ form, title, conflictText, notFoundSubject, onClose, submitLabel, notice, children }: SheetProps<D, Fd>) {
  const { submit } = form;
  return (
    <FormSheet
      title={title}
      formId={form.formId}
      submitLabel={submitLabel ?? (form.creating ? F.create : F.save)}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={form.dirty}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} {...(form.reload ?? {})} conflictText={conflictText} context={{ notFoundSubject }} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? form.summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
          {notice}
        </>
      }
    >
      {children}
    </FormSheet>
  );
}
