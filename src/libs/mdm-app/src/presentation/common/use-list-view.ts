import { useCollectionViewPreference, viewPreferenceKey, type CollectionViewState } from '@suite/ui';
import { use } from 'react';
import { MdmSessionContext } from '../../application/session-context.ts';

/**
 * Vista y columnas de una lista de MDM (G-1578), guardadas por usuario y por lista. Tolera la ausencia de sesión (paneles
 * que se montan fuera del marco de MDM): entonces la preferencia es solo por lista.
 */
export function useListView(listKey: string, columns: ReadonlyArray<{ readonly id: string; readonly required?: boolean }>, defaultHidden: readonly string[] = []): CollectionViewState {
  const session = use(MdmSessionContext);
  return useCollectionViewPreference({ storageKey: viewPreferenceKey(`mdm.${listKey}`, session?.userId), columns, defaultHidden });
}
