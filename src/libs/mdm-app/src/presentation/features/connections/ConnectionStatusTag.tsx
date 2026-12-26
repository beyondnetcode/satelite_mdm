import { Tag, type TagTone } from '@suite/ui';
import { statusOf, type ConnectionStatus, type DataConnection } from '../../../domain/data-connection.ts';
import { CONNECTIONS_TEXTS as T } from './texts.ts';

const TONES: Readonly<Record<ConnectionStatus, TagTone>> = { untested: 'attention', passed: 'success', failed: 'block', paused: 'outline' };

export function ConnectionStatusTag({ connection }: { readonly connection: DataConnection }) {
  const status = statusOf(connection);
  return (
    <Tag size="compact" tone={TONES[status]}>
      {T.status[status]}
    </Tag>
  );
}
