import type { ReactNode } from 'react';
import { joinClasses } from '../join-classes.ts';

interface SectionCardProps {
  readonly title: string;
  readonly children: ReactNode;
  readonly className?: string;
  /**
   * `outlined` (por omisión): tarjeta delineada de M3. `flat`: la sección sin caja, con espacio arriba y un divisor
   * `outline-variant` sobre el título (UI-SIL-001 §3.6, «agrupar sin caja, con espacio y un divisor»), para fichas
   * que apilan varias secciones sin anidar cajas.
   */
  readonly variant?: 'outlined' | 'flat';
}

const VARIANT_CLASSES: Readonly<Record<NonNullable<SectionCardProps['variant']>, string>> = {
  outlined: 'rounded-md border border-outline-variant p-4',
  flat: 'border-t border-outline-variant pt-4',
};

/**
 * Sección con nombre: su título la nombra para navegar por regiones con el lector de pantalla. Por omisión es una
 * tarjeta delineada de M3 (outlined card); con `variant="flat"`, una sección sin caja separada por un divisor. La usan
 * la ficha del expediente y las pantallas de consulta.
 */
export function SectionCard({ title, children, className, variant = 'outlined' }: SectionCardProps) {
  return (
    <section aria-label={title} className={joinClasses('flex flex-col gap-2', VARIANT_CLASSES[variant], className)}>
      <h2 className="text-title-medium">{title}</h2>
      {children}
    </section>
  );
}
