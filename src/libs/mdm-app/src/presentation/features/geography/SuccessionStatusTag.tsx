import type { SuccessionStatus } from '@mdm/contracts';
import type { MdmIconName } from '../../common/MdmIcon.tsx';
import { StatusTag, type TagTone } from '../../common/StatusTag.tsx';
import { SUCCESSION_TEXTS as T } from './change-texts.ts';

const TAG: Readonly<Record<SuccessionStatus, { readonly tone: TagTone; readonly icon: MdmIconName }>> = {
  Proposed: { tone: 'quiet', icon: 'call_split' },
  Approved: { tone: 'progress', icon: 'sync' },
  Applied: { tone: 'ready', icon: 'check_circle' },
  Rejected: { tone: 'outline', icon: 'cancel' },
};

/** Estado de una sucesión (UI-MDM-002 §3.1): el texto lleva el significado, no el color. */
export function SuccessionStatusTag({ status, size = 'compact' }: { readonly status: SuccessionStatus; readonly size?: 'compact' | 'regular' }) {
  return <StatusTag {...TAG[status]} text={T.statuses[status]} size={size} />;
}
