import { restoreDefaults, validateBrandKit, type BrandKit, type BrandingPort, type BrandingWrite, type FieldProblem } from '@suite/studio';
import { useSnackbar } from '@suite/ui';
import { useState } from 'react';
import { BRANDING_TEXTS as T } from './texts.ts';

export type Confirmation = 'publish' | 'discard' | 'restore' | null;

export interface BrandDraft {
  readonly kit: BrandKit;
  readonly update: (next: BrandKit) => void;
  /** Hay cambios en pantalla que aún no están en el borrador guardado. */
  readonly dirty: boolean;
  readonly problems: readonly FieldProblem[];
  /** El mensaje de un campo, solo tras intentar guardar o publicar (no se marca en rojo mientras se escribe). */
  readonly error: (field: string) => string | undefined;
  /** Errores de lectura de archivos (imagen o fuente), por campo. */
  readonly setFileError: (field: string, message: string | null) => void;
  readonly confirmation: Confirmation;
  readonly ask: (confirmation: Confirmation) => void;
  readonly saveDraft: () => void;
  readonly publish: () => void;
  readonly discard: () => void;
  readonly restore: () => void;
  readonly togglePreview: () => void;
}

/**
 * El borrador de la marca en pantalla y sus acciones (D-054): guardar como borrador, publicar, descartar, restaurar los valores
 * de la plataforma y ver el borrador en toda la aplicación. Valida antes de escribir y explica por qué no se pudo.
 */
export function useBrandDraft(port: BrandingPort): BrandDraft {
  const snackbar = useSnackbar();
  const [kit, setKit] = useState<BrandKit>(port.draft);
  const [submitted, setSubmitted] = useState(false);
  const [fileErrors, setFileErrors] = useState<Readonly<Record<string, string>>>({});
  const [confirmation, setConfirmation] = useState<Confirmation>(null);
  const problems = validateBrandKit(kit);
  const dirty = JSON.stringify(kit) !== JSON.stringify(port.draft);

  const blocked = () => {
    setSubmitted(true);
    if (problems.length === 0 && Object.keys(fileErrors).length === 0) return false;
    snackbar.show({ text: T.feedback.invalid });
    return true;
  };
  const report = (result: BrandingWrite, done: string) => {
    if (result.ok) snackbar.show({ text: done });
    else snackbar.show({ text: result.reason === 'quota' ? T.feedback.quota : T.feedback.invalid });
    return result.ok;
  };

  return {
    kit,
    update: setKit,
    dirty,
    problems,
    error: (field) => fileErrors[field] ?? (submitted ? problems.find((problem) => problem.field === field)?.message : undefined),
    setFileError: (field, message) =>
      setFileErrors((current) => {
        const rest = Object.fromEntries(Object.entries(current).filter(([key]) => key !== field));
        return message === null ? rest : { ...rest, [field]: message };
      }),
    confirmation,
    ask: (next) => {
      if (next === 'publish' && blocked()) return;
      setConfirmation(next);
    },
    saveDraft: () => {
      if (blocked()) return;
      report(port.saveDraft(kit), T.feedback.draftSaved);
    },
    publish: () => {
      setConfirmation(null);
      report(port.publish(kit), T.feedback.published);
    },
    discard: () => {
      setConfirmation(null);
      port.discardDraft();
      snackbar.show({ text: T.feedback.discarded });
    },
    restore: () => {
      setConfirmation(null);
      setKit(restoreDefaults(kit));
      snackbar.show({ text: T.feedback.restored });
    },
    togglePreview: () => {
      if (port.previewing) {
        port.setPreviewing(false);
        return;
      }
      if (dirty) {
        if (blocked() || !report(port.saveDraft(kit), T.feedback.draftSaved)) return;
      }
      port.setPreviewing(true);
    },
  };
}
