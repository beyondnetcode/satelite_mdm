import type { PartyRoleType, RoleTypeImpact } from '@mdm/contracts';
import { useSnackbar } from '@suite/ui';
import { useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { readAllAffected, readRoleTypeImpact } from '../../../application/role-type-impact.ts';
import type { RoleTypeDraft } from '../../../domain/role-type-form.ts';
import { impactCsv, proposalKey, rulesChanged } from '../../../domain/role-type-impact.ts';
import { downloadTextFile } from './download-file.ts';
import { ROLE_TYPE_DIALOG_TEXTS as T } from './texts.ts';

export interface RoleTypeImpactReview {
  /** El impacto de las reglas propuestas, si ya se revisó y el borrador sigue con esas reglas; si no, `null`. */
  readonly shown: RoleTypeImpact | null;
  readonly downloading: boolean;
  /**
   * Antes de guardar un cambio de reglas: lee cuántas organizaciones dejarían de cumplirlas. Devuelve `true` si hay
   * afectadas y todavía no se revisó (el aviso queda a la vista y no se guarda); `false` si se puede guardar.
   */
  readonly review: () => Promise<boolean>;
  /** Descarga la lista completa de afectadas como CSV. */
  readonly download: () => Promise<void>;
}

/**
 * Revisión del impacto de cambiar `allowedPartyTypes` o `requiresFiscalIdentifier` de un tipo de rol (C-18, G-604, observación
 * 22). No bloquea el cambio: avisa, ofrece la lista y deja guardar de todos modos con un segundo envío.
 */
export function useRoleTypeImpact(type: PartyRoleType | null, draft: RoleTypeDraft): RoleTypeImpactReview {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const [read, setRead] = useState<{ readonly key: string; readonly impact: RoleTypeImpact } | null>(null);
  const [downloading, setDownloading] = useState(false);
  const shown = read !== null && read.key === proposalKey(draft) ? read.impact : null;

  async function review(): Promise<boolean> {
    if (type === null || shown !== null || !rulesChanged(type, draft)) return false;
    const impact = await readRoleTypeImpact(gateway, type.code, draft);
    if (impact === null || impact.affectedCount === 0) return false;
    setRead({ key: proposalKey(draft), impact });
    return true;
  }

  async function download(): Promise<void> {
    if (type === null) return;
    setDownloading(true);
    try {
      downloadTextFile(T.impactFile(type.code), impactCsv(await readAllAffected(gateway, type.code, draft)));
    } catch {
      snackbar.show({ text: T.impactDownloadFailed });
    } finally {
      setDownloading(false);
    }
  }

  return { shown, downloading, review, download };
}
