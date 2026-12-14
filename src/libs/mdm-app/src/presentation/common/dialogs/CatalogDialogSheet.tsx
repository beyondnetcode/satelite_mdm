import { ErrorSummary } from '@suite/ui';
import type { ReactNode } from 'react';
import type { ProblemContext } from '../problem-text.ts';
import { FormSheet } from './FormSheet.tsx';
import type { DraftForm } from './use-draft-form.ts';
import type { SubmitAction } from './use-submit-action.ts';
import { WriteNotice } from './WriteNotice.tsx';

interface Props<D, K extends string, T> {
  readonly form: DraftForm<D, K>;
  readonly submit: SubmitAction;
  /** La versión con la que se abrió la edición; `null` en el alta (no hay «Recargar y revisar»). */
  readonly version: { readonly reloading: boolean; readonly reload: () => Promise<T | null> } | null;
  /** El borrador de un registro recargado («Descartar mis cambios»). */
  readonly fromItem: (item: T) => D;
  readonly title: string;
  readonly submitLabel: string;
  readonly dirty: boolean;
  readonly conflictText: string;
  readonly notFoundSubject: NonNullable<ProblemContext['notFoundSubject']>;
  readonly onClose: () => void;
  /** Aviso propio del formulario, tras el resumen de errores (p. ej. el impacto de un cambio). */
  readonly notice?: ReactNode;
  readonly children: ReactNode;
}

/**
 * Hoja de un formulario de catálogo de MDM con el aviso del último envío (D-MDM-14 ante `412`: «Recargar y revisar» conserva
 * el borrador y «Descartar mis cambios» lo cambia por el registro recargado; `403` sin cerrar) y el resumen de errores enfocado.
 */
export function CatalogDialogSheet<D, K extends string, T>({ form, submit, version, fromItem, conflictText, notFoundSubject, notice, children, ...sheet }: Props<D, K, T>) {
  async function reload(keepDraft: boolean): Promise<void> {
    if (version === null) return;
    const fresh = await version.reload();
    if (fresh === null) return;
    if (!keepDraft) form.setDraft(fromItem(fresh));
    submit.dismiss();
  }

  return (
    <FormSheet
      {...sheet}
      formId={form.formId}
      onSubmit={submit.submit}
      pending={submit.pending}
      notices={
        <>
          <WriteNotice
            state={submit.state}
            {...(version === null ? {} : { onReload: () => void reload(true), onDiscard: () => void reload(false), reloading: version.reloading, conflictText })}
            context={{ notFoundSubject }}
          />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? form.summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
          {notice}
        </>
      }
    >
      {children}
    </FormSheet>
  );
}
