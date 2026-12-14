import { DANGEROUS_GOODS_DESCRIPTION_MAX, DANGEROUS_GOODS_NAME_MAX } from '@mdm/contracts';
import { TextAreaField } from '@suite/ui';
import { NameField } from '../logistics-catalog/CatalogFormFields.tsx';
import type { CatalogForm } from '../logistics-catalog/use-catalog-form.ts';

interface Draft {
  readonly name: string;
  readonly description: string;
}

interface Props<D, Fd extends string> {
  readonly form: CatalogForm<D, Fd | 'name' | 'description'>;
  readonly item: { readonly code: string } | null;
  /** Etiqueta y ayuda de «Descripción»: la de la categoría añade cómo resumir la definición oficial. */
  readonly texts: { readonly description: string; readonly descriptionHelp: string };
}

/** «Nombre» y «Descripción» de una categoría o un IMO (API-MDM-005 §3.7 y §3.8): los mismos topes en los dos. */
export function NameAndDescriptionFields<D extends Draft, Fd extends string>({ form, item, texts }: Props<D, Fd>) {
  const { draft, errors, submit } = form;
  return (
    <>
      <NameField form={form} item={item} maxLength={DANGEROUS_GOODS_NAME_MAX} />
      <TextAreaField
        fieldId={form.id('description')}
        label={texts.description}
        help={texts.descriptionHelp}
        value={draft.description}
        max={DANGEROUS_GOODS_DESCRIPTION_MAX}
        currentValue={draft.description}
        readOnly={submit.pending}
        error={errors.description}
        // Aserción justificada: `description` es un campo de `D`; TypeScript no sabe que `Partial<D>` lo admite.
        onChange={(event) => form.change({ description: event.target.value } as Partial<D>, 'description')}
        onBlur={() => form.blur('description')}
      />
    </>
  );
}
