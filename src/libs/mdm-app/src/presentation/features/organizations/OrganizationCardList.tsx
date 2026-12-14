import type { PartySummary } from '@mdm/contracts';
import { CardList } from '@suite/ui';
import { PartyStatusTag } from '../../common/PartyStatusTag.tsx';
import { organizationPath } from '../../mdm-roots.ts';
import { primaryIdentifierText, rolesText, type RoleNames } from './organization-display.ts';
import { ORGANIZATIONS_TEXTS as T } from './texts.ts';

interface Props {
  readonly items: readonly PartySummary[];
  readonly roleNames: RoleNames;
  readonly totalCount: number;
}

/**
 * Lista de tarjetas de P-MDM-01 en `compact` (UI-MDM-001 §3.2): sin tablas a 320 px (WCAG 1.4.10). Es el patrón
 * `CardList` de la suite: el código es el titular enlazado y todo el elemento es su objetivo táctil.
 */
export function OrganizationCardList({ items, roleNames, totalCount }: Props) {
  return (
    <CardList
      label={T.caption(totalCount)}
      rows={items}
      rowKey={(party) => party.id}
      rowHref={(party) => organizationPath(party.id)}
      title={(party) => party.code}
      body={(party) => (
        <>
          <span className="text-body-large">{party.legalName}</span>
          <span className="text-body-medium text-on-surface-variant">
            <span className="tabular-nums">{primaryIdentifierText(party)}</span>
            <span aria-hidden="true"> · </span>
            <span className="sr-only">, </span>
            {rolesText(party, roleNames)}
          </span>
          <span>
            <PartyStatusTag status={party.status} />
          </span>
        </>
      )}
    />
  );
}
