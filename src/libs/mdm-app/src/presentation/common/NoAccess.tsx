import { useDocumentTitle } from '@suite/ui';
import { MDM_TITLE_SUFFIX } from '../mdm-roots.ts';
import { MdmHomeLink } from './MdmHomeLink.tsx';

/**
 * Dirección de un área de MDM que el rol no lee (`mdm-access.ts`): no se monta la pantalla ni se consulta nada. El servidor
 * respondería `403` igualmente: esto solo evita ofrecer lo que no se puede hacer (ADR-0165 P-SEC-01).
 */
export function NoAccess() {
  useDocumentTitle('Sin acceso', MDM_TITLE_SUFFIX);
  return (
    <div className="flex flex-col gap-4 py-4">
      <MdmHomeLink />
      <h1 className="text-headline-small">Sin acceso a esta pantalla</h1>
      <p className="max-w-prose text-body-large text-on-surface-variant">
        Tu rol en MDM no incluye esta información. Si la necesitas, pide acceso a tu responsable de MDM.
      </p>
    </div>
  );
}
