import { EmptyState } from '@suite/ui';
import type { ReactNode } from 'react';
import { LOCAL_SEARCH_NONE, LOCAL_SEARCH_NONE_HINT } from './local-search.ts';

interface Props {
  /** Texto aplicado en la barra (`''` sin búsqueda). */
  readonly text: string;
  /** Elementos del catálogo antes de filtrar. */
  readonly total: number;
  /** Vacío por los filtros sin texto («No hay tipos de rol activos.»). */
  readonly none: string;
  /** El catálogo no tiene ningún elemento. */
  readonly noneAtAll: string;
  /** Apoyo del vacío por filtros («Enciende «Mostrar inactivos»…»). */
  readonly hint?: ReactNode;
}

/**
 * Los vacíos de un catálogo pequeño con `EmptyState` de la suite (UI-MDM-001 §4.2): sin elementos, sin resultados para
 * lo buscado (anunciado, WCAG 4.1.3) y vacío por los filtros. Cada uno con su texto, nunca un párrafo suelto.
 */
export function LocalCatalogEmpty({ text, total, none, noneAtAll, hint }: Props) {
  if (total === 0) return <EmptyState icon="info" title={noneAtAll} />;
  if (text !== '') {
    return (
      <EmptyState icon="search" announce title={LOCAL_SEARCH_NONE(text)}>
        {LOCAL_SEARCH_NONE_HINT}
      </EmptyState>
    );
  }
  return (
    <EmptyState icon="tune" title={none}>
      {hint}
    </EmptyState>
  );
}
