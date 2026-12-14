import type { ReactNode } from 'react';
import { joinClasses } from '../join-classes.ts';

interface ListPageProps {
  /** La cabecera de la pantalla (`PageHeader` de `@suite/header`): título, ayuda ⓘ y acción principal. */
  readonly header: ReactNode;
  /** Fila 1: la búsqueda en píldora de 48 dp (`ListSearchBar` o la de la bandeja). Ancho fluido hasta 720 dp. */
  readonly search?: ReactNode;
  /** Fila 2: los chips de filtro de 32 dp (y «Borrar filtros» al final, si aplica), con ajuste de línea. */
  readonly filters?: ReactNode;
  /**
   * En lugar de `search` y `filters`: un bloque de búsqueda que ya pinta las dos filas (búsqueda hasta 720 dp y chips debajo) y
   * sus filtros aplicados, como el de las bandejas con «Búsqueda avanzada».
   */
  readonly searchPanel?: ReactNode;
  /** Avisos de ámbito o de búsqueda incompleta, entre los filtros y los resultados. */
  readonly notices?: ReactNode;
  /** Los resultados: barra de resultados, tabla o lista, estados vacío, de carga y de error. */
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02): una sola anatomía para toda pantalla que sirve para encontrar
 * registros —cabecera, búsqueda, filtros, avisos y resultados— apoyada directamente en `surface`, **sin tarjeta envolvente**:
 * la separación la dan el espaciado (24 dp entre bloques, 12 dp entre búsqueda y filtros) y el divisor de la tabla. La pantalla
 * aporta el contenido de cada hueco; la disposición, el ancho de la búsqueda y el ritmo vertical son de la plantilla.
 *
 * ```tsx
 * <ListPage header={<PageHeader title="Naves" help={…} />} search={<ListSearchBar … />} filters={<ChoiceChip … />}>
 *   <CollectionView … toolbarStart={<ResultCount … />} />
 * </ListPage>
 * ```
 */
export function ListPage({ header, search, filters, searchPanel, notices, children, className }: ListPageProps) {
  return (
    <div data-pattern="list-page" className={joinClasses('flex flex-col gap-6 pb-8', className)}>
      {header}
      {searchPanel}
      {(search !== undefined || filters !== undefined) && (
        <div className="flex flex-col gap-3">
          {search !== undefined && <div className="w-full max-w-180">{search}</div>}
          {filters !== undefined && <div className="flex flex-wrap items-center gap-2">{filters}</div>}
        </div>
      )}
      {notices}
      <div className="flex min-w-0 flex-col">{children}</div>
    </div>
  );
}

/** El contador de la barra de resultados (UI-SUITE-001 §4.2): `body-medium`, `on-surface-variant`; `status` (región en vivo cortés), como los contadores de MDM. */
export function ResultCount({ children }: { readonly children: ReactNode }) {
  return (
    <p role="status" className="text-body-medium text-on-surface-variant">
      {children}
    </p>
  );
}
