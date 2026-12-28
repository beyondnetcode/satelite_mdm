import type { SiteLocation } from '@mdm/contracts';
import { ActiveStatus } from '@suite/ui';
import { LOCATION_TEXTS as T } from './texts.ts';

/** Una activa fuera de sus fechas tampoco admite usos nuevos, y se dice por qué. */
export function LocationStatus({ item }: { readonly item: Pick<SiteLocation, 'status' | 'isUsable'> }) {
  return <ActiveStatus active={item.isUsable} activeText={T.active} inactiveText={item.status === 'Active' ? T.outOfValidity : T.inactive} />;
}
