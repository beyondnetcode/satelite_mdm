import { Button } from '@suite/ui';
import type { ComponentPropsWithRef } from 'react';

/**
 * Botón relleno de error para la acción de una confirmación terminal (UI-MDM-001 §3.5: `bg-error text-on-error`,
 * 6,46:1 en claro y 7,72:1 en oscuro). Es la variante `danger` de `Button` de `ui-suite`: mismas medidas y los mismos
 * estados (deshabilitado, `aria-disabled`, foco) que el resto de botones (G-580).
 */
export function DangerButton(props: ComponentPropsWithRef<'button'>) {
  return <Button variant="danger" {...props} />;
}
