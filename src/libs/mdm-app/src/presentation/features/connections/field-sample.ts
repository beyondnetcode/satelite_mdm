import { formatCivilDate, formatDateTime } from '@suite/ui';
import type { FieldType } from '../../../domain/message-schema.ts';
import { COMPOSER_TEXTS as T } from './composer-texts.ts';

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';

/** Un valor de ejemplo en una línea; lo que lleva datos dentro se resume, porque entero se ve en el mensaje. */
export function sampleText(type: FieldType, value: unknown): string {
  if (Array.isArray(value)) return T.items(value.length);
  if (typeof value === 'boolean') return value ? T.yes : T.no;
  if (typeof value === 'number') return String(value);
  if (typeof value === 'object' && value !== null) return T.group;
  if (!isText(value)) return T.empty;
  if (type === 'instant') return formatDateTime(value);
  return type === 'date' ? formatCivilDate(value) : value;
}
