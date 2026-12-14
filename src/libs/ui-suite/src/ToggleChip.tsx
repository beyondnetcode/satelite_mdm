import type { ComponentPropsWithoutRef } from 'react';
import { Icon } from './Icon.tsx';
import { joinClasses } from './join-classes.ts';

interface Props extends Omit<ComponentPropsWithoutRef<'button'>, 'onChange' | 'children' | 'type' | 'aria-pressed'> {
  /** Texto del chip, que es también su nombre accesible («Pendientes de aprobación»). */
  readonly label: string;
  readonly selected: boolean;
  readonly onChange: (selected: boolean) => void;
}

/**
 * Filter chip de un solo valor (M3, forma `small`): un conmutador que enciende o apaga un filtro de la línea de chips
 * («Pendientes de aprobación», «Solo válidos para documentos»). 32 dp visibles con objetivo de 48 dp (`target-48`).
 * Apagado: borde `outline` y `on-surface-variant`; encendido: `secondary-container` con `check`. El estado se lee en
 * `aria-pressed`, no por el color (WCAG 1.4.1). Para elegir un valor de varios, `ChoiceChip`; para varios, `FilterChip`.
 */
export function ToggleChip({ label, selected, onChange, className, ...rest }: Props) {
  return (
    <button
      {...rest}
      type="button"
      aria-pressed={selected}
      onClick={() => onChange(!selected)}
      className={joinClasses(
        'state-layer target-48 relative inline-flex h-chip cursor-pointer items-center gap-2 rounded-sm pr-4 text-label-large whitespace-nowrap',
        selected ? 'bg-secondary-container pl-2 text-on-secondary-container' : 'border border-outline pl-4 text-on-surface-variant',
        className,
      )}
    >
      {selected && <Icon name="check" className="size-4.5" />}
      {label}
    </button>
  );
}
