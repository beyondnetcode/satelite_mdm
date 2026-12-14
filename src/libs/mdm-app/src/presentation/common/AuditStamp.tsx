import { DateTime } from '@suite/ui';
import { useActorLabel } from '../../application/session-context.ts';
import { isKnownActor } from '../../domain/actor-label.ts';

/**
 * Cuándo y quién de la auditoría (`createdAt`/`createdBy`, `updatedAt`/`updatedBy`…), regla del propietario del 2026-11-26
 * (D-1072): el instante con `<DateTime>` —fecha y hora con segundos en la región y la zona del navegador, el ISO solo en
 * `dateTime`— y el actor por su nombre (`useActorLabel`: el de la sesión si es quien mira, «otro usuario» si no). Nunca un GUID
 * ni un `sub`; si no consta quién, solo la fecha.
 */
export function AuditStamp({ at, by }: { readonly at: string; readonly by?: string | null | undefined }) {
  const actorName = useActorLabel();
  const who = actorName(by);
  return (
    <>
      <DateTime instant={at} />
      {isKnownActor(who) && ` · ${who}`}
    </>
  );
}
