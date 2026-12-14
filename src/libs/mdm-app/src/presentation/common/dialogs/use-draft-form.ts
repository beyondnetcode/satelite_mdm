import { useId, useState, type Dispatch, type SetStateAction } from 'react';

/** Un texto por campo con problema. */
export type FieldMessages<K extends string> = Partial<Readonly<Record<K, string>>>;

/** Los problemas de cada campo, en texto y en el orden de `fields`. */
export function fieldMessages<K extends string, I>(fields: readonly K[], issues: Partial<Readonly<Record<K, I>>>, message: (field: K, issue: I) => string): FieldMessages<K> {
  const messages: Partial<Record<K, string>> = {};
  for (const field of fields) {
    const issue = issues[field];
    if (issue !== undefined) messages[field] = message(field, issue);
  }
  return messages;
}

export interface DraftFormOptions<D, K extends string> {
  readonly initial: () => D;
  /** Los errores locales de un borrador, ya en texto (el servidor decide igualmente). */
  readonly validate: (draft: D) => FieldMessages<K>;
  /** Orden del resumen de errores (el del formulario); sin él, el orden en que se registraron. */
  readonly order?: readonly K[];
}

export interface DraftForm<D, K extends string> {
  readonly formId: string;
  /** El borrador con el que se abrió: la base de «¿hay cambios sin guardar?». */
  readonly initial: D;
  readonly draft: D;
  readonly setDraft: Dispatch<SetStateAction<D>>;
  readonly errors: FieldMessages<K>;
  readonly setErrors: (errors: FieldMessages<K>) => void;
  /** Los errores locales del borrador actual (el `validate` de `useCatalogSave`). */
  readonly localErrors: () => FieldMessages<K>;
  /** Cambia el borrador y quita el error del campo que se corrige (`null`: ninguno). */
  readonly change: (next: Partial<D>, field: K | null) => void;
  /** Al salir del campo: su error local, si lo hay. */
  readonly blur: (field: K) => void;
  readonly id: (field: string) => string;
  /** Errores para el resumen enfocado al enviar (WCAG 3.3.1). */
  readonly summary: ReadonlyArray<{ readonly fieldId: string; readonly message: string }>;
}

/**
 * Borrador controlado de un formulario de catálogo de MDM: un error nunca borra lo escrito (WCAG 3.3.7), la validación local
 * corre al salir de cada campo y al enviar, y el resumen sigue el orden del formulario. El guardado es de `useCatalogSave`.
 */
export function useDraftForm<D, K extends string>(options: DraftFormOptions<D, K>): DraftForm<D, K> {
  const { validate, order } = options;
  const formId = useId();
  const [initial] = useState<D>(options.initial);
  const [draft, setDraft] = useState<D>(initial);
  const [errors, setErrors] = useState<FieldMessages<K>>({});
  const id = (field: string): string => `${formId}-${field}`;
  // Aserción justificada: las claves de `FieldMessages<K>` son de `K`; `Object.keys` las ensancha a `string`.
  const fields = order ?? (Object.keys(errors) as K[]);

  return {
    formId,
    initial,
    draft,
    setDraft,
    errors,
    setErrors,
    localErrors: () => validate(draft),
    change: (next, field) => {
      setDraft((previous) => ({ ...previous, ...next }));
      // Aserción justificada: filtrar las entradas deja claves de `K`; `Object.fromEntries` las ensancha a `string`.
      if (field !== null) setErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== field)) as FieldMessages<K>);
    },
    blur: (field) => {
      const message = validate(draft)[field];
      if (message !== undefined) setErrors((previous) => ({ ...previous, [field]: message }));
    },
    id,
    summary: fields.flatMap((field) => {
      const message = errors[field];
      return message === undefined ? [] : [{ fieldId: id(field), message }];
    }),
  };
}
