import { problemFrom, type Redistribution } from '@mdm/contracts';
import { LoadError, useDocumentTitle } from '@suite/ui';
import { BackLink } from '../../common/BackLink.tsx';
import { StatusTag } from '../../common/StatusTag.tsx';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { isWebUrl } from '../../../domain/source-form.ts';
import { CODE_SCHEME_TEXTS, REDISTRIBUTION_LABEL, SOURCE_TEXTS } from './texts.ts';

/** Estado del esquema: activo (`ready`) o inactivo (`quiet`). El texto lleva el significado. */
export function CodeSchemeStatusTag({ isActive, size = 'compact' }: { readonly isActive: boolean; readonly size?: 'compact' | 'regular' }) {
  return isActive ? (
    <StatusTag tone="ready" icon="check_circle" text={CODE_SCHEME_TEXTS.active} size={size} />
  ) : (
    <StatusTag tone="quiet" icon="pause" text={CODE_SCHEME_TEXTS.inactive} size={size} />
  );
}

/**
 * Redistribución de la fuente (UI-MDM-002 §3.8.1, DV-GEO-11): en esta pantalla la licencia es el objeto, así que los
 * tres valores se pintan, también el nominal.
 */
export function RedistributionTag({ value, size = 'compact' }: { readonly value: Redistribution; readonly size?: 'compact' | 'regular' }) {
  switch (value) {
    case 'InternalOnly':
      return <StatusTag tone="quiet" icon="lock" text={REDISTRIBUTION_LABEL[value]} size={size} />;
    case 'RedistributableWithAttribution':
      return <StatusTag tone="quiet" icon="info" text={REDISTRIBUTION_LABEL[value]} size={size} />;
    case 'Redistributable':
      return <StatusTag tone="ready" icon="check_circle" text={REDISTRIBUTION_LABEL[value]} size={size} />;
  }
}

/**
 * Nombre de la licencia, como enlace a su texto si la URL es web (ADR-0165 P-SEC-05: otra pestaña sin `opener` ni
 * `referrer`, y lo dice); cualquier otra forma se muestra como texto.
 */
export function LicenseLink({ name, url }: { readonly name: string; readonly url: string | null }) {
  if (url === null || !isWebUrl(url)) return <span>{name}</span>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4">
      {name} <span className="sr-only">{SOURCE_TEXTS.opensInNewTab}</span>
    </a>
  );
}

function FichaNotFound({ backTo, backLabel, message }: { readonly backTo: string; readonly backLabel: string; readonly message: string }) {
  useDocumentTitle(CODE_SCHEME_TEXTS.pageNotFound, MDM_TITLE_SUFFIX);
  return (
    <div className="flex flex-col gap-4 py-4">
      <BackLink to={backTo}>{backLabel}</BackLink>
      <h1 className="text-headline-small">{CODE_SCHEME_TEXTS.pageNotFound}</h1>
      <p className="max-w-prose text-body-large text-on-surface-variant">{message}</p>
    </div>
  );
}

interface FichaLoadErrorProps {
  readonly error: unknown;
  readonly subject: string;
  readonly backTo: string;
  readonly backLabel: string;
  readonly notFound: string;
  readonly onRetry: () => void;
}

/** La ficha no se pudo leer: `404` con la vuelta a la lista; cualquier otro error, con «Reintentar». */
export function FichaLoadError({ error, subject, backTo, backLabel, notFound, onRetry }: FichaLoadErrorProps) {
  if (problemFrom(error)?.status === 404) return <FichaNotFound backTo={backTo} backLabel={backLabel} message={notFound} />;
  return <LoadError subject={subject} error={error} onRetry={onRetry} />;
}
