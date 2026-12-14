import { Button } from '../../Button.tsx';
import { formatAge } from '../../format.ts';
import type { ReactNode } from 'react';

interface Reading {
  /** «43 solicitudes · últimos 90 días»: lo que dice la lista. Se anuncia al cambiar (WCAG 4.1.3). */
  readonly summary: ReactNode;
  /** Instante de la lectura (ms desde la época, `dataUpdatedAt`); 0 = aún sin lectura. */
  readonly readAt: number;
  readonly now: Date;
}

/** Con «Actualizar» en la línea: su nombre accesible contiene el texto visible (WCAG 2.5.3). */
interface WithRefresh extends Reading {
  readonly onRefresh: () => void;
  readonly refreshLabel: string;
}

/** Sin «Actualizar»: la pantalla ya lo ofrece en otro sitio (la barra de la tabla) y no se duplica. */
interface WithoutRefresh extends Reading {
  readonly onRefresh?: undefined;
  readonly refreshLabel?: undefined;
}

type Props = WithRefresh | WithoutRefresh;

/**
 * Línea de resultado (R-12 y R-15 del anexo A1 §12): «{resumen} · actualizado hace 2 min», con «Actualizar» al lado
 * de la lectura que refresca cuando la pantalla no lo tiene en otro sitio. Solo el resumen es región en vivo: la
 * antigüedad cambia cada 30 s y anunciarla sería ruido.
 */
export function ResultLine({ summary, readAt, now, onRefresh, refreshLabel }: Props) {
  const age = readAt === 0 ? null : formatAge(now.getTime() - readAt);
  return (
    <div className="flex flex-wrap items-center gap-x-1 text-body-small text-on-surface-variant">
      {/* `status`: se anuncia sin interrumpir (WCAG 4.1.3), como la cantidad de resultados de las demás listas. */}
      <p role="status" className="tabular-nums">
        {summary}
      </p>
      {age !== null && <span className="tabular-nums">· actualizado {age}</span>}
      {/* Botón de texto de 32 dp (`xs`, D-994 §2), con objetivo táctil de 48 dp. */}
      {onRefresh !== undefined && (
        <Button aria-label={refreshLabel} onClick={onRefresh} size="xs">
          Actualizar
        </Button>
      )}
    </div>
  );
}
