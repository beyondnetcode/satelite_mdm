import { hasProblemCode } from '@mdm/contracts';
import { LoadError, LoadingBar, Skeleton, useDocumentTitle } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { BackLink } from '../../common/BackLink.tsx';
import type { RoleNames } from '../../common/field-messages.ts';
import { NotFound } from '../../common/NotFound.tsx';
import { MDM_TITLE_SUFFIX, ORGANIZATIONS_PATH } from '../../mdm-roots.ts';
import { PartyDetail } from './PartyDetail.tsx';
import { PARTY_TEXTS as T } from './texts.ts';

/**
 * P-MDM-02 «Ficha de la organización» (US-MDM-002; UX-MDM-001 §5.4; UI-MDM-001 §3.3): cabecera con estado y
 * acciones según estado y rol, aviso de estado y secciones en pestañas. Archivada o fusionada: solo lectura total
 * (`INV-PTY-11`), sin menú ni acciones por fila; las pestañas siguen navegables.
 */
export function PartyPage() {
  const { partyId = '' } = useParams();
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const party = useQuery(mdmQueries.party(gateway, session.role, partyId));
  const roleTypes = useQuery(mdmQueries.roleTypes(gateway));
  const roleNames: RoleNames = Object.fromEntries((roleTypes.data?.items ?? []).map((type) => [type.code, type.name]));
  useDocumentTitle(party.data === undefined ? 'Ficha de la organización' : party.data.code, MDM_TITLE_SUFFIX);

  if (party.isError && hasProblemCode(party.error, 'common.not_found')) return <NotFound message={T.notFound} />;
  return (
    <div className="flex flex-col gap-6 py-2">
      <BackLink to={ORGANIZATIONS_PATH}>{T.back}</BackLink>
      {party.isPending && (
        <>
          <LoadingBar subject={T.loadingSubject} />
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-6 w-80" />
        </>
      )}
      {party.isError && <LoadError subject={T.loadingSubject} error={party.error} onRetry={() => void party.refetch()} />}
      {party.data !== undefined && <PartyDetail key={party.data.id} party={party.data} roleNames={roleNames} roleTypes={roleTypes.data?.items ?? []} />}
    </div>
  );
}
