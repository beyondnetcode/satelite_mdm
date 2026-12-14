import type { SystemOrigin } from '@mdm/contracts';
import type { MdmIconName } from '../../common/MdmIcon.tsx';
import { StatusTag } from '../../common/StatusTag.tsx';
import { ORIGIN_LABELS } from './texts.ts';

const ORIGIN_ICONS: Readonly<Record<SystemOrigin, MdmIconName>> = { INTERNAL: 'apps', GROUP: 'link', CUSTOMER: 'public' };

/**
 * Procedencia del sistema (PROP-MDM-006 §9.3): de la suite, del grupo o de clientes. Ninguna es una excepción, así que callan
 * (`quiet`) y se distinguen por el icono y por el texto, que lleva el significado.
 */
export function SystemOriginTag({ origin }: { readonly origin: SystemOrigin }) {
  return <StatusTag tone="quiet" icon={ORIGIN_ICONS[origin]} text={ORIGIN_LABELS[origin]} />;
}
