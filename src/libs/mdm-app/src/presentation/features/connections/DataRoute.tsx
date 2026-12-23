import { Icon, type IconName } from '@suite/ui';
import { brokerDestinations, brokerOf, usesWebhook, type ConnectionDraft } from '../../../domain/data-connection.ts';
import { COMPOSER_TEXTS as T } from './composer-texts.ts';

interface Stop {
  readonly id: string;
  readonly icon: IconName;
  readonly title: string;
  readonly text: string;
}

function middleOf(draft: ConnectionDraft): Stop {
  const broker = brokerOf(draft);
  const { title } = T.option[draft.consumption === 'api' ? 'api' : draft.delivery];
  if (broker === null) return { id: 'way', icon: draft.consumption === 'api' ? 'public' : 'send', title, text: usesWebhook(draft) ? draft.url : '' };
  const names = brokerDestinations(draft).filter((name) => name !== '');
  return { id: 'way', icon: 'table_rows', title, text: names.length > 1 ? `${names[0] ?? ''} +${String(names.length - 1)}` : (names[0] ?? '') };
}

type Roles = readonly [mdm: string, system: string];

function rolesOf(draft: ConnectionDraft): Roles {
  if (draft.consumption === 'api') return [T.mdmRole.answers, T.systemRole.asks];
  if (draft.delivery === 'feed') return [T.mdmRole.answers, T.systemRole.polls];
  return draft.delivery === 'webhook' ? [T.mdmRole.sends, T.systemRole.receives] : [T.mdmRole.writes, T.systemRole.reads];
}

/** De dónde salen los datos, por dónde van y a dónde llegan, de un vistazo. */
export function DataRoute({ draft }: { readonly draft: ConnectionDraft }) {
  const [mdm, system] = rolesOf(draft);
  const name = draft.name.trim();
  const stops: readonly Stop[] = [
    { id: 'mdm', icon: 'storage', title: 'MDM', text: mdm },
    middleOf(draft),
    { id: 'system', icon: 'apps', title: name === '' ? T.yourSystem : name, text: system },
  ];
  return (
    <ol aria-label={T.route} className="flex flex-col gap-2 medium:flex-row medium:items-stretch">
      {stops.map((stop, index) => (
        <li key={stop.id} className="flex min-w-0 flex-1 items-center gap-2">
          {index > 0 && <Icon name="arrow_forward" className="hidden text-on-surface-variant medium:block" />}
          <span className="flex min-w-0 flex-1 items-center gap-3 rounded-md bg-surface-container-low px-4 py-3">
            <Icon name={stop.icon} className="text-primary" />
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-title-small">{stop.title}</span>
              {stop.text !== '' && <span className="truncate text-body-small text-on-surface-variant">{stop.text}</span>}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}
