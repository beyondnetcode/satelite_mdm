import { ActiveStatus } from '@suite/ui';
import { SERVICE_CATALOG_STATE_TEXTS as T } from './texts.ts';

/**
 * Estado de la categoría o de la unidad: activa (`ready`) o inactiva (`quiet`), como el tipo de rol. El catálogo no
 * guarda la primera activación, así que lo recién creado y lo desactivado se ven igual: «Inactiva». Icono y texto; la
 * fila inactiva no se atenúa.
 */
export function ServiceCatalogStatusTag({ isActive }: { readonly isActive: boolean }) {
  return <ActiveStatus active={isActive} activeText={T.active} inactiveText={T.inactive} />;
}
