import { useDocumentTitle } from '@suite/ui';
import { MDM_TITLE_SUFFIX } from '../mdm-roots.ts';
import { COMMON_TEXTS } from './common-texts.ts';
import { MdmHomeLink } from './MdmHomeLink.tsx';

/** `common.not_found` y direcciones desconocidas dentro de MDM (UX-MDM-001 §6.1). */
export function NotFound({ message }: { readonly message: string }) {
  useDocumentTitle(COMMON_TEXTS.notFoundTitle, MDM_TITLE_SUFFIX);
  return (
    <div className="flex flex-col gap-4 py-4">
      <MdmHomeLink />
      <h1 className="text-headline-small">{COMMON_TEXTS.notFoundTitle}</h1>
      <p className="max-w-prose text-body-large text-on-surface-variant">{message}</p>
    </div>
  );
}
