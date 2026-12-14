import { hasProblemCode, normalizeLogisticsCode, type LogisticsCatalogItem } from '@mdm/contracts';
import { useSnackbar } from '@suite/ui';
import { useId, useRef, useState } from 'react';
import { attemptWrite } from '../../../application/party-writes.ts';
import { isDraftDirty, type CatalogIssue } from '../../../domain/logistics-catalog.ts';
import { useSubmitAction, type SubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { logProblem, problemSentence } from '../../common/problem-text.ts';
import { serverFieldIssue } from '../../common/server-fields.ts';
import { announceSaved, rejectStatus, useActiveSwitch, type ActiveSwitchState } from './ActiveAndPeriod.tsx';

type Messages<F extends string> = Partial<Readonly<Record<F, string>>>;

export interface CatalogFormOptions<T extends LogisticsCatalogItem, D extends { readonly code: string }, F extends string> {
  /** `null`: alta. */
  readonly item: T | null;
  readonly initial: () => D;
  /** Campos con mensaje, en el orden del formulario (el del resumen de errores). */
  readonly fields: readonly F[];
  /** Reglas locales que anticipan las del contrato (el servidor decide igualmente). */
  readonly validate: (draft: D) => Partial<Readonly<Record<F, CatalogIssue>>>;
  /** Texto de un problema de campo (UX-MDM-005 §6.2); el borrador nombra al dueño de un código ya usado. */
  readonly message: (field: F, issue: CatalogIssue, draft: D) => string;
  /**
   * Reglas que dependen de otros catálogos cargados, con su texto: cuentan solo en un campo sin otro problema (p. ej. un
   * tipo activo que pasa a un régimen inactivo, D-1062).
   */
  readonly crossCheck?: (draft: D) => Messages<F>;
  /** Antes de escribir: `true` detiene el envío para mostrar su efecto; el siguiente envío guarda (p. ej. SU-CEX-07). */
  readonly holdBeforeWrite?: (draft: D) => boolean;
  /**
   * Escritura: sin versión, el alta; con versión, la corrección con `If-Match`. `requested` es el `active` del mismo cuerpo
   * (D-1062, atómico): se suma al cuerpo tal cual; vacío si el interruptor no se movió.
   */
  readonly save: (draft: D, version: number | null, requested: { readonly active?: boolean }) => Promise<unknown>;
  /** `logistics.approve` (D-1062): encender «Activo» en un sembrado pendiente es validarlo. */
  readonly canValidate?: boolean;
  /** Los `409` propios del estado del catálogo, en texto amigable (p. ej. «activa antes su categoría»). */
  readonly explainStatus?: (error: unknown, draft: D) => string | null;
  /** Rechazos propios del catálogo que van a un campo (`409` de la marca fija, `422` de los pies). */
  readonly rejection?: (error: unknown, draft: D) => Messages<F> | null;
  /** `CT-02` y `CT-04`…: para el registro de errores. */
  readonly operations: { readonly create: string; readonly change: string };
  readonly reload: () => Promise<T | null>;
  readonly fromItem: (item: T) => D;
  readonly afterWrite: () => Promise<void>;
  readonly onCreated: (code: string) => void;
  readonly onClose: () => void;
}

export interface CatalogForm<D, F extends string> {
  readonly formId: string;
  readonly creating: boolean;
  readonly draft: D;
  readonly errors: Messages<F>;
  readonly dirty: boolean;
  readonly submit: SubmitAction;
  /** Errores para el resumen enfocado al enviar (WCAG 3.3.1). */
  readonly summary: ReadonlyArray<{ readonly fieldId: string; readonly message: string }>;
  readonly id: (field: F) => string;
  /** Cambia el borrador y quita el error del campo que se corrige. */
  readonly change: (next: Partial<D>, field: F) => void;
  /** Al salir del campo: su error local, si lo hay. */
  readonly blur: (field: F) => void;
  /** Al salir de «Código»: lo normaliza (recorte y mayúsculas) y lo valida. */
  readonly blurCode: () => void;
  /** El interruptor «Activo» del formulario (D-1062), que viaja en el mismo cuerpo. */
  readonly status: ActiveSwitchState;
  /** «Recargar y revisar» y «Descartar mis cambios» de D-CEX-15; `null` en el alta (no hay versión). */
  readonly reload: { readonly onReload: () => void; readonly onDiscard: () => void; readonly reloading: boolean } | null;
}

/** Rechazos comunes del servidor que van a un campo (RC-07): código repetido o mal formado y la forma de un campo. */
function commonRejection<F extends string>(error: unknown, fields: readonly F[], message: (field: F, issue: CatalogIssue) => string): Messages<F> | null {
  const code = fields.find((field) => field === 'code');
  // Aserción justificada (aquí y abajo): un objeto con una sola clave, que es de `F`; TypeScript no estrecha una clave calculada.
  if (code !== undefined && (hasProblemCode(error, 'logistics.code_not_unique') || hasProblemCode(error, 'logistics.code_invalid'))) return { [code]: problemSentence(error) } as Messages<F>;
  const invalid = serverFieldIssue(error);
  const field = fields.find((item) => item === invalid?.field);
  if (invalid === null || field === undefined) return null;
  const text = invalid.issue.kind === 'required' || invalid.issue.kind === 'date_invalid' ? message(field, { kind: invalid.issue.kind }) : problemSentence(error);
  return { [field]: text } as Messages<F>;
}

/**
 * Formulario de alta o corrección de un catálogo pequeño de contenedor (D-CEX-03, D-CEX-05 y D-CEX-06): el borrador
 * controlado (un error nunca borra lo escrito, WCAG 3.3.7), la validación local al salir de cada campo y al enviar,
 * los rechazos del servidor en su campo sin cerrar (RC-07), `403` en el aviso sin cerrar (RC-09) y `412` con el
 * borrador conservado y «Recargar y revisar» (RC-08). La versión de `If-Match` es la del registro al abrir.
 */
export function useCatalogForm<T extends LogisticsCatalogItem, D extends { readonly code: string }, F extends string>(options: CatalogFormOptions<T, D, F>): CatalogForm<D, F> {
  const { item, fields, validate, message, save, rejection, operations, afterWrite, onCreated, onClose } = options;
  const snackbar = useSnackbar();
  const formId = useId();
  const creating = item === null;
  const [initial] = useState<D>(options.initial);
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Messages<F>>({});
  const [version, setVersion] = useState(item?.version ?? null);
  const [reloading, setReloading] = useState(false);
  const saved = useRef(false);
  const status = useActiveSwitch(item, options.canValidate ?? false);

  function localErrors(source: D = draft): Messages<F> {
    const found = validate(source);
    const cross: Messages<F> = options.crossCheck?.(source) ?? {};
    const messages: Partial<Record<F, string>> = {};
    for (const field of fields) {
      const issue = found[field];
      const text = issue === undefined ? cross[field] : message(field, issue, source);
      if (text !== undefined) messages[field] = text;
    }
    return messages;
  }

  /** Antes de escribir: los errores locales o una confirmación pendiente detienen el envío; `null`, se escribe. */
  function stopBeforeWrite(): SubmitResult | null {
    const found = localErrors();
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    return options.holdBeforeWrite?.(draft) === true ? { kind: 'idle' } : null;
  }

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const stop = stopBeforeWrite();
    if (stop !== null) return stop;
    // D-1062: datos y estado en UNA llamada; el servidor aplica todo o nada.
    const outcome = await attemptWrite(() => save(draft, version, status.requested));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await announceSaved({ requested: status.requested, code: normalizeLogisticsCode(draft.code), creating, onCreated, show: (text) => snackbar.show({ text }), afterWrite });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    if (rejectStatus(status, outcome.error, (error) => options.explainStatus?.(error, draft) ?? null)) return { kind: 'invalid' };
    const mapped = rejection?.(outcome.error, draft) ?? commonRejection(outcome.error, fields, (field, issue) => message(field, issue, draft));
    if (mapped !== null) {
      setErrors(mapped);
      return { kind: 'invalid' };
    }
    logProblem(creating ? operations.create : operations.change, outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(keepDraft: boolean): Promise<void> {
    setReloading(true);
    try {
      const fresh = await options.reload();
      if (fresh === null) return;
      setVersion(fresh.version);
      status.adopt(fresh, keepDraft);
      if (!keepDraft) setDraft(options.fromItem(fresh));
      submit.dismiss();
    } finally {
      setReloading(false);
    }
  }

  const id = (field: F): string => `${formId}-${field}`;

  return {
    formId,
    creating,
    draft,
    errors,
    dirty: status.dirtyWith(isDraftDirty(initial, draft)),
    status,
    submit,
    summary: fields.flatMap((field) => {
      const text = errors[field];
      return text === undefined ? [] : [{ fieldId: id(field), message: text }];
    }),
    id,
    change: (next, field) => {
      setDraft((previous) => ({ ...previous, ...next }));
      // Aserción justificada: filtrar las entradas de `Messages<F>` deja claves de `F`; `Object.fromEntries` las ensancha a `string`.
      setErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== field)) as Messages<F>);
    },
    blur: (field) => {
      const text = localErrors()[field];
      if (text !== undefined) setErrors((previous) => ({ ...previous, [field]: text }));
    },
    blurCode: () => {
      const normalized = { ...draft, code: normalizeLogisticsCode(draft.code) };
      setDraft(normalized);
      const code = fields.find((field) => field === 'code');
      const text = code === undefined ? undefined : localErrors(normalized)[code];
      if (code !== undefined && text !== undefined) setErrors((previous) => ({ ...previous, [code]: text }));
    },
    reload: creating ? null : { onReload: () => void reload(true), onDiscard: () => void reload(false), reloading },
  };
}
