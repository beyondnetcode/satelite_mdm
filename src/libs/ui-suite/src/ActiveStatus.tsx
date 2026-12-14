import { Tag, type TagSize } from './Tag.tsx';

interface ActiveStatusProps {
  readonly active: boolean;
  /** «Activo», «Activa», «Vigente»: el texto concuerda con el registro. */
  readonly activeText?: string;
  /** «Inactivo», «Inactiva», «Vencido». */
  readonly inactiveText?: string;
  /** 24 dp en tablas y tarjetas (por omisión); 32 dp en la cabecera de una ficha. */
  readonly size?: TagSize;
}

/**
 * Indicador de estado de ciclo de vida común de la suite (UI-SUITE-001 §4.5, PS-05): lo nominal calla —icono `check_circle` en
 * `success` y texto, sin relleno— y lo inactivo es neutro —icono `pause` y texto en `on-surface-variant`—. Es el mismo que ya
 * usaba MDM, de modo que «Activo» se ve igual en SIL y en MDM. Los estados que piden actuar o impiden avanzar no van aquí: son
 * `Tag` con tono `attention` o `block`. Nunca solo color (WCAG 1.4.1): el significado va en el texto.
 */
export function ActiveStatus({ active, activeText = 'Activo', inactiveText = 'Inactivo', size = 'compact' }: ActiveStatusProps) {
  return active ? (
    <Tag tone="ready" icon="check_circle" size={size}>
      {activeText}
    </Tag>
  ) : (
    <Tag tone="quiet" icon="pause" size={size}>
      {inactiveText}
    </Tag>
  );
}
