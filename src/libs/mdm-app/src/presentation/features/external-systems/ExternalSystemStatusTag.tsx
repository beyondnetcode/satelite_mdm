import { ActiveStatus } from '@suite/ui';
import { EXTERNAL_SYSTEM_TEXTS as T } from './texts.ts';

/** Estado del sistema externo: activo (`ready`) o inactivo (`quiet`), como el tipo de rol. El texto lleva el significado. */
export function ExternalSystemStatusTag({ isActive }: { readonly isActive: boolean }) {
  return <ActiveStatus active={isActive} activeText={T.active} inactiveText={T.inactive} />;
}
