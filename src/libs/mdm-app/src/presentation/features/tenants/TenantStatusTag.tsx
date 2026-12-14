import type { TenantStatus } from '@mdm/contracts';
import type { MdmIconName } from '../../common/MdmIcon.tsx';
import { StatusTag, type TagTone } from '../../common/StatusTag.tsx';
import { TENANT_STATUS_TEXT } from './texts.ts';

/** Estado del Tenant con texto (UI-MDM-001 §2.3): activo nominal, suspendido en atención y archivado delineado (terminal). */
const DISPLAY: Readonly<Record<TenantStatus, { readonly tone: TagTone; readonly icon: MdmIconName }>> = {
  Active: { tone: 'ready', icon: 'check_circle' },
  Suspended: { tone: 'attention', icon: 'pause' },
  Archived: { tone: 'outline', icon: 'block' },
};

export function TenantStatusTag({ status, size }: { readonly status: TenantStatus; readonly size?: 'compact' | 'regular' }) {
  const display = DISPLAY[status];
  return <StatusTag tone={display.tone} icon={display.icon} text={TENANT_STATUS_TEXT[status]} {...(size === undefined ? {} : { size })} />;
}
