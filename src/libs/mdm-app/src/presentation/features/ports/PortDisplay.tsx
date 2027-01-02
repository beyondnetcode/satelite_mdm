import { ActiveStatus } from '@suite/ui';
import type { PlaceStatus, TradeFunction, UneceStatus } from '@mdm/contracts';
import { MdmIcon } from '../../common/MdmIcon.tsx';
import { StatusTag } from '../../common/StatusTag.tsx';
import { FUNCTION_NAME, PORT_TEXTS as T, UNECE_STATUS_NAME } from './texts.ts';

/*
 * Piezas de Puertos que se repiten en la lista y en la ficha. Todo estado lleva icono y texto (WCAG 1.4.1): nunca solo
 * color. Los iconos son decorativos; el significado va en el texto.
 */

/** Banda de licencia (UX-MDM-005 §5.3, G-616): datos de UN/LOCODE de uso interno; no hay exportar ni compartir. */
export function InternalUseBand() {
  return (
    <p className="flex items-center gap-2 rounded-md bg-surface-container-high px-4 py-3 text-body-medium text-on-surface">
      <MdmIcon name="lock" className="size-5 text-on-surface-variant" />
      {T.internalUse}
    </p>
  );
}

/** Funciones como chips de texto; la frontera heredada se dice como tal. */
export function FunctionChips({ functions }: { readonly functions: readonly TradeFunction[] }) {
  if (functions.length === 0) return <span>—</span>;
  return (
    <ul className="flex flex-wrap gap-1" aria-label={T.columns.functions}>
      {functions.map((item) => (
        <li key={item} className="inline-flex h-6 items-center rounded-sm border border-outline-variant px-2 text-label-medium text-on-surface-variant">
          {item === 'BORDER_CROSSING' ? `${FUNCTION_NAME[item]} (heredada)` : FUNCTION_NAME[item]}
        </li>
      ))}
    </ul>
  );
}

export function UsableTag({ usable, size = 'compact' }: { readonly usable: boolean; readonly size?: 'compact' | 'regular' }) {
  return usable ? (
    <StatusTag tone="ready" icon="check_circle" text={`${T.columns.usable}: ${T.yes}`} size={size} />
  ) : (
    <StatusTag tone="outline" icon="block" text={`${T.columns.usable}: ${T.no}`} size={size} />
  );
}

/** Variante corta para la celda de la columna «Válido para documentos». */
export function UsableCell({ usable }: { readonly usable: boolean }) {
  return usable ? <StatusTag tone="ready" icon="check_circle" text={T.yes} /> : <StatusTag tone="outline" icon="block" text={T.no} />;
}

export function PortStatusTag({ status, size = 'compact' }: { readonly status: PlaceStatus; readonly size?: 'compact' | 'regular' }) {
  return <ActiveStatus active={status === 'Active'} activeText={T.active} inactiveText={T.inactive} size={size === 'regular' ? 'standard' : 'compact'} />;
}

export function UneceStatusText({ status }: { readonly status: UneceStatus | null }) {
  if (status === null) return <span>{T.uneceStatusNone}</span>;
  return (
    <span>
      <span translate="no" className="tabular-nums">{status}</span>
      <span className="block text-body-small text-on-surface-variant">{UNECE_STATUS_NAME[status]}</span>
    </span>
  );
}

export function InternalUseTag() {
  return <StatusTag tone="outline" icon="lock" text={T.internalUseTag} size="regular" />;
}
