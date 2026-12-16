import type { ReactNode } from 'react';
import { joinClasses } from '../join-classes.ts';

interface SectionCardProps {
  readonly title: string;
  readonly children: ReactNode;
  readonly className?: string;
  /** Etiqueta corta en mayúsculas sobre el título (eyebrow de la guía Doukast, D-055). */
  readonly eyebrow?: string;
  /**
   * `filled` (por omisión): tarjeta rellena de M3 (`surface-container-low`, esquina grande, sin borde) al estilo de los
   * paneles de Google Drive (D-055). `flat`: la sección sin caja, con espacio arriba y un divisor `outline-variant` sobre
   * el título (UI-SIL-001 §3.6, «agrupar sin caja, con espacio y un divisor»), para fichas que apilan varias secciones
   * sin anidar cajas.
   */
  readonly variant?: 'filled' | 'flat';
}

const VARIANT_CLASSES: Readonly<Record<NonNullable<SectionCardProps['variant']>, string>> = {
  filled: 'rounded-xl bg-surface-container-low p-4 medium:p-6',
  flat: 'border-t border-outline-variant pt-4',
};

/**
 * Sección con nombre: su título la nombra para navegar por regiones con el lector de pantalla. Por omisión es una
 * tarjeta rellena de M3; con `variant="flat"`, una sección sin caja separada por un divisor. La usan la ficha del
 * expediente y las pantallas de consulta.
 */
export function SectionCard({ title, children, className, eyebrow, variant = 'filled' }: SectionCardProps) {
  return (
    <section aria-label={title} className={joinClasses('flex flex-col gap-2', VARIANT_CLASSES[variant], className)}>
      <div className="flex flex-col gap-1">
        {eyebrow !== undefined && <p className="eyebrow">{eyebrow}</p>}
        <h2 className="text-title-large">{title}</h2>
      </div>
      {children}
    </section>
  );
}
