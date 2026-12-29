import type { SuiteTenantStatus } from '@mdm/contracts';
import type { MdmIconName } from '../../common/MdmIcon.tsx';
import { StatusTag, type TagTone } from '../../common/StatusTag.tsx';
import { SUITE_TENANT_STATUS_TEXT } from './texts.ts';

const DISPLAY: Readonly<Record<SuiteTenantStatus, { readonly tone: TagTone; readonly icon: MdmIconName }>> = {
  TRIAL: { tone: 'ready', icon: 'schedule' },
  ACTIVE: { tone: 'ready', icon: 'check_circle' },
  SUSPENDED: { tone: 'attention', icon: 'pause' },
  CANCELLED: { tone: 'outline', icon: 'block' },
  DELETED: { tone: 'outline', icon: 'block' },
};

export function SuiteTenantStatusTag({ status }: { readonly status: SuiteTenantStatus }) {
  return <StatusTag tone={DISPLAY[status].tone} icon={DISPLAY[status].icon} text={SUITE_TENANT_STATUS_TEXT[status]} />;
}
