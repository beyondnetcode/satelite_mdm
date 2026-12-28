import type { SyncStatus } from '@mdm/contracts';
import { localized } from '@suite/ui';
import type { MdmIconName } from './MdmIcon.tsx';
import { StatusTag, type TagTone } from './StatusTag.tsx';

/**
 * Estado de sincronización de una referencia externa (UI-MDM-001 §2.4): color, icono y texto. `SyncFailed` no lleva
 * causa ni reintento: el contrato no los expone (SU-MDM-17, G-568).
 */
export const SYNC_STATUS_DISPLAY = localized<Readonly<Record<SyncStatus, { readonly tone: TagTone; readonly icon: MdmIconName; readonly text: string }>>>({
  es: {
    Linked: { tone: 'ready', icon: 'link', text: 'Vinculada' },
    PendingSync: { tone: 'progress', icon: 'sync', text: 'Pendiente de sincronizar' },
    SyncFailed: { tone: 'block', icon: 'sync_problem', text: 'Falló la sincronización' },
    Unlinked: { tone: 'outline', icon: 'link_off', text: 'Desvinculada' },
  },
  en: {
    Linked: { tone: 'ready', icon: 'link', text: 'Linked' },
    PendingSync: { tone: 'progress', icon: 'sync', text: 'Pending sync' },
    SyncFailed: { tone: 'block', icon: 'sync_problem', text: 'Sync failed' },
    Unlinked: { tone: 'outline', icon: 'link_off', text: 'Unlinked' },
  },
});

export function SyncStatusTag({ syncStatus }: { readonly syncStatus: SyncStatus }) {
  const display = SYNC_STATUS_DISPLAY[syncStatus];
  return <StatusTag tone={display.tone} icon={display.icon} text={display.text} />;
}
