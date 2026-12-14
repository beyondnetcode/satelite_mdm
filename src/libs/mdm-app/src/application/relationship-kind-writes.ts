import type { RelationshipKind, RelationshipKindImpact } from '@mdm/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { toRoleRulesInput, type RoleRuleDraft } from '../domain/relationship-kind-rules.ts';
import { useMdmGateway } from './gateway-context.ts';
import { RELATIONSHIP_KINDS_KEY, mdmQueries } from './queries.ts';
import { useLoadedItem, type LoadedItem } from './loaded-item.ts';

/** Extremos afectados que se muestran antes de guardar; el conteo es siempre el total. */
export const IMPACT_PREVIEW_LIMIT = 20;

/**
 * Caché de servidor del catálogo de tipos de relación (C-04, 0.21.0). Cada tipo tiene su versión: tras cambiar la regla
 * (C-24) se invalidan todas las lecturas del catálogo, también la que filtra «Otra organización» al iniciar una relación.
 */
export interface RelationshipKindCache {
  /** Vuelve a leer el catálogo sin caché y devuelve el tipo, o `null` si ya no existe o no se pudo leer. */
  readonly reload: (code: string) => Promise<RelationshipKind | null>;
  readonly afterWrite: () => Promise<void>;
  /** C-25 con el borrador: los extremos de relaciones vigentes que dependen de un rol que se quita (primera página). */
  readonly impact: (code: string, draft: RoleRuleDraft) => Promise<RelationshipKindImpact>;
}

export function useRelationshipKindCache(): RelationshipKindCache {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  return useMemo(
    () => ({
      reload: async (code: string) => {
        try {
          const catalog = await queryClient.query({ ...mdmQueries.relationshipKinds(gateway), staleTime: 0 });
          return catalog.items.find((kind) => kind.code === code) ?? null;
        } catch {
          return null;
        }
      },
      afterWrite: () => queryClient.invalidateQueries({ queryKey: RELATIONSHIP_KINDS_KEY }),
      impact: (code: string, draft: RoleRuleDraft) => {
        const input = toRoleRulesInput(draft);
        return gateway.getRelationshipKindImpact(code, {
          fromRoleTypeCodes: input.fromRoleTypeCodes,
          toRoleTypeCodes: input.toRoleTypeCodes,
          limit: IMPACT_PREVIEW_LIMIT,
          cursor: null,
        });
      },
    }),
    [queryClient, gateway],
  );
}

export type LoadedRelationshipKind = LoadedItem<RelationshipKind>;

/** Versión cargada de un tipo de relación abierto en un formulario: no sigue a la caché (el servidor responde `412`). */
export function useLoadedRelationshipKind(kind: RelationshipKind, cache: RelationshipKindCache): LoadedRelationshipKind {
  return useLoadedItem(kind.version, () => cache.reload(kind.code));
}
