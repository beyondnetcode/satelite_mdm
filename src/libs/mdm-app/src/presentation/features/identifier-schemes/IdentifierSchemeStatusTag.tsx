import { ActiveStatus } from '@suite/ui';
import { IDENTIFIER_SCHEME_TEXTS as T } from './texts.ts';

/** Estado del tipo de documento: activo (`ready`) o inactivo (`quiet`). El texto lleva el significado. */
export function IdentifierSchemeStatusTag({ isActive }: { readonly isActive: boolean }) {
  return <ActiveStatus active={isActive} activeText={T.active} inactiveText={T.inactive} />;
}
