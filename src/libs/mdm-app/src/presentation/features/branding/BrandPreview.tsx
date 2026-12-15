import { brandKitBranding, type BrandKit } from '@suite/studio';
import { BrandingContext, Button, InlineNotice, Logo, RadioGroup, Tag, TextField } from '@suite/ui';
import { useId, useMemo, useState, type CSSProperties } from 'react';
import { useDraftVariables } from './panels.tsx';
import { BRANDING_TEXTS as T } from './texts.ts';

type Scheme = 'light' | 'dark';

/**
 * VISTA PREVIA EN VIVO de la marca (D-054). Las variables CSS se heredan: el contenedor redefine las del borrador y los
 * componentes REALES de la suite que lleva dentro se pintan con ellas, sin tocar el resto de la página. Se puede ver en claro
 * o en oscuro con independencia del esquema de la página.
 */
export function BrandPreview({ kit, fontReady }: { readonly kit: BrandKit; readonly fontReady: boolean }) {
  const [scheme, setScheme] = useState<Scheme>('light');
  const variables = useDraftVariables(kit, scheme);
  const branding = useMemo(() => brandKitBranding(kit), [kit]);
  const headingId = useId();
  const font = kit.typography.typeface === 'custom' && fontReady ? kit.typography.customFont : null;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="text-title-large">
          {T.preview.title}
        </h2>
        <RadioGroup<Scheme>
          legend={T.preview.scheme}
          options={[
            { value: 'light', label: T.preview.light },
            { value: 'dark', label: T.preview.dark },
          ]}
          value={scheme}
          onChange={setScheme}
        />
      </div>
      {/* La familia propia, validada (nombre y cuerpo base64), para la vista previa y la muestra de «Tipografía». */}
      {font !== null && <style>{`@font-face { font-family: '${font.family}'; src: url('${font.dataUrl}'); font-display: swap; }`}</style>}
      <BrandingContext value={branding}>
        <div
          role="region"
          aria-label={T.preview.region}
          data-brand-preview={scheme}
          // `--field-background` se resuelve donde se declara (`:root`, con la superficie de la página): se vuelve a declarar
          // aquí para que la muesca de las etiquetas tome la superficie de la vista previa.
          style={{ ...(variables as CSSProperties), '--field-background': 'var(--md-sys-color-surface)', colorScheme: scheme, fontFamily: 'var(--md-sys-typeface-plain)' } as CSSProperties}
          className="flex flex-col overflow-hidden rounded-large border border-outline-variant bg-surface text-on-surface"
        >
          <PreviewBar kit={kit} />
          <PreviewBody />
        </div>
      </BrandingContext>
    </section>
  );
}

function PreviewBar({ kit }: { readonly kit: BrandKit }) {
  return (
    <div className="flex items-center gap-3 bg-surface-container px-4 py-3">
      <Logo shape="isotype" background="light" size="bar" informative />
      <span className="truncate text-title-medium">{kit.identity.productName}</span>
      {kit.identity.instanceName !== null && <span className="truncate text-label-large text-on-surface-variant">{kit.identity.instanceName}</span>}
      <span className="ms-auto h-8 w-24 rounded-full bg-brand" aria-hidden="true" />
    </div>
  );
}

function PreviewBody() {
  return (
    <div className="flex flex-col gap-4 p-4">
      <h3 className="text-headline-small">{T.preview.navTitle}</h3>
      <TextField label={T.preview.field} value={T.preview.fieldValue} readOnly />
      <div className="flex flex-col gap-2 rounded-medium bg-surface-container-low p-4">
        <span className="text-title-medium">{T.preview.card}</span>
        <span className="text-body-medium text-on-surface-variant">{T.preview.cardMeta}</span>
        <div className="flex flex-wrap gap-2">
          <Tag tone="success">{T.preview.active}</Tag>
          <Tag tone="attention">{T.preview.pending}</Tag>
          <Tag tone="block">{T.preview.blocked}</Tag>
        </div>
      </div>
      <InlineNotice severity="info">{T.preview.notice}</InlineNotice>
      {/* Botones de muestra: no hacen nada (vista previa). */}
      <div className="flex flex-wrap gap-2" inert>
        <Button variant="filled">{T.preview.filled}</Button>
        <Button variant="tonal">{T.preview.tonal}</Button>
        <Button variant="outlined">{T.preview.outlined}</Button>
      </div>
    </div>
  );
}
