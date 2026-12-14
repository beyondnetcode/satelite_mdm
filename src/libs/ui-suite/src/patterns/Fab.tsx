import { createPortal } from 'react-dom';
import { Link, type LinkProps } from 'react-router';
import { fabStyles } from '../Button.tsx';
import { useFloatingPlace } from '../floating-stack.tsx';
import { Icon, type IconName } from '../Icon.tsx';
import { joinClasses } from '../join-classes.ts';

export { FabHost } from '../floating-stack.tsx';

interface FabProps extends Omit<LinkProps, 'children' | 'className' | 'style'> {
  readonly icon: IconName;
  /** Texto del botón; cuando solo se ve el icono pasa a solo lectores de pantalla y el nombre accesible no cambia. */
  readonly label: string;
  /**
   * El flag: se adapta solo al tamaño de la ventana (M3).
   * - `compact` (teléfono): se acomoda en la pila fija de abajo a la derecha del `FabHost`, encima de los demás que haya,
   *   y se ve solo el icono.
   * - `medium` (tableta): igual, pero con su texto.
   * - `expanded` o mayor (laptop): no flota; queda en línea, donde se coloque.
   * Sin el flag es un FAB en línea en cualquier tamaño.
   */
  readonly floating?: boolean;
  /** Posición en la pila: menor, más abajo. Con el mismo valor, el orden en que se montan (por omisión, 0). */
  readonly order?: number;
  /** Gris (`secondary-container`) en vez del azul de la acción principal: para destinos y acciones secundarias. */
  readonly tonal?: boolean;
  readonly className?: string;
}

/**
 * FAB extendido de M3 como enlace de navegación (56 dp, `primary-container`). Con `floating` basta ponerlo en la
 * pantalla: no hay que posicionarlo, dejar espacio para otro FAB ni preguntar el tamaño de la ventana.
 *
 * ```tsx
 * <Fab floating to="/service-requests/new" icon="add" label="Nueva solicitud" />
 * <Fab floating order={1} to={`${base}/modificar`} icon="edit" label="Modificar" />  // encima del anterior
 * ```
 */
export function Fab({ icon, label, floating = false, order = 0, tonal = false, className, ...link }: FabProps) {
  const place = useFloatingPlace(floating);
  if (place.kind === 'pending') return null;
  if (place.kind === 'inline') {
    return (
      <Link {...link} className={fabStyles(className, tonal)}>
        <Icon name={icon} />
        {label}
      </Link>
    );
  }
  return createPortal(
    <Link {...link} style={{ order }} className={fabStyles(joinClasses(place.iconOnly && 'w-14 px-0', className), tonal)}>
      <Icon name={icon} />
      <span className={place.iconOnly ? 'sr-only' : undefined}>{label}</span>
    </Link>,
    place.stack,
  );
}
