/* eslint-disable jsx-a11y/no-noninteractive-element-to-interactive-role -- patrón de menú del APG: ul con role menu y li con role none; no hay elemento nativo equivalente */
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button, IconButton } from './Button.tsx';
import { Icon, type IconName } from './Icon.tsx';
import { joinClasses } from './join-classes.ts';
import { isMenuItem, toBlocks, type MenuEntry } from './menu-entries.ts';
import { moveMenuFocus } from './menu-focus.ts';
import { MenuOption } from './menu-option.tsx';
import { fixedPlacementFor, placementFor, type MenuPlacement } from './menu-placement.ts';
import { useAnchoredPopover } from './use-anchored-popover.ts';
import { useDisclosure } from './use-disclosure.ts';

export type { MenuDivider, MenuEntry, MenuItem, MenuSection } from './menu-entries.ts';
export { SelectionMenu } from './SelectionMenu.tsx';

interface ActionMenuProps {
  /** Nombre accesible del botón de icono que lo abre: «Más acciones». */
  readonly label: string;
  readonly icon?: IconName;
  readonly items: readonly MenuEntry[];
  /** Nombre del menú, si difiere del del botón: «Columnas». */
  readonly menuLabel?: string;
  /**
   * Texto visible: el disparador pasa a botón de texto de M3 con el icono delante («Exportar»). Sin él, es
   * un botón de icono con su tooltip.
   */
  readonly text?: string;
  /** Hay una acción en curso: el disparador no abre el menú y lo anuncia (`aria-busy`). */
  readonly busy?: boolean;
  readonly className?: string;
  /**
   * Abre el menú con un botón delineado de texto en lugar de un botón de icono (divulgación progresiva, p. ej.
   * «Usuarios de prueba»). Entonces `label` es el nombre del menú y el texto del botón es `triggerText`; el menú
   * se alinea al inicio del botón.
   */
  readonly triggerText?: string;
  /**
   * Menú largo: se ajusta al espacio libre de la ventana —se abre hacia donde más cabe y, si no cabe entero, se
   * desplaza por dentro con una barra fina— en lugar de empujar o recortar la página. Sin él, el menú no cambia.
   */
  readonly scrollable?: boolean;
}

interface MenuTriggerProps {
  readonly pin: (node: HTMLButtonElement | null) => void;
  readonly label: string;
  readonly icon: IconName;
  readonly text: string | undefined;
  readonly triggerText: string | undefined;
  readonly busy: boolean;
  readonly open: boolean;
  readonly panelId: string;
  readonly onToggle: () => void;
}

/**
 * El botón que abre el menú: de icono (con tooltip); con `text`, de texto de M3 con el icono delante; con
 * `triggerText`, delineado con el texto y la flecha de despliegue detrás.
 */
function MenuTrigger({ pin, label, icon, text, triggerText, busy, open, panelId, onToggle }: MenuTriggerProps) {
  const common = {
    ref: pin,
    'aria-haspopup': 'menu' as const,
    'aria-expanded': open,
    'aria-controls': open ? panelId : undefined,
    'aria-busy': busy || undefined,
    'aria-disabled': busy || undefined,
    onClick: busy ? undefined : onToggle,
  };
  if (triggerText !== undefined) {
    // Divulgación progresiva («Usuarios de prueba»): botón delineado; su nombre es el texto visible.
    return (
      <Button variant="outlined" className="pr-4 pl-6" {...common}>
        {triggerText}
        <Icon name="expand_more" className="size-4.5" />
      </Button>
    );
  }
  if (text === undefined) {
    return (
      <IconButton aria-label={label} {...common}>
        <Icon name={icon} />
      </IconButton>
    );
  }
  // Botón de texto de M3 con icono delante (12 dp a la izquierda, 16 dp a la derecha): su nombre es el texto.
  return (
    <Button aria-label={label === text ? undefined : label} className="pr-4 pl-3" {...common}>
      <Icon name={icon} className="size-4.5" />
      {text}
    </Button>
  );
}

/**
 * Menú de M3 abierto desde un botón de icono (forma `extra-small`, elementos de 48 dp, elevación 2).
 * El menú sube a la capa superior (`popover="manual"`) y se coloca con `position: fixed` desde la caja medida del
 * disparador antes de pintar; lo sigue al desplazar o cambiar el tamaño de la ventana y se abre hacia arriba si no cabe
 * abajo. Así ningún ancestro lo recorta ni lo tapa: ni el `overflow` de la región de la tabla, ni el `@container`, ni el
 * contexto de apilamiento de cada fila con `row-state` (G-1590). Sigue siendo hijo del contenedor en el DOM, de modo que
 * el clic fuera, `Escape`, el `Tab` atrapado y el resto inerte funcionan igual. Sin la API Popover (jsdom) se pinta
 * `absolute` bajo el botón, como antes.
 * Patrón de menú del APG: el foco entra en el primer elemento; las flechas, Inicio y Fin se mueven;
 * `Escape` cierra y devuelve el foco al botón; `Tab` recorre sus elementos sin salir (P-UX-08). Si ningún elemento está disponible,
 * no hay menú que mostrar.
 */
// eslint-disable-next-line complexity -- cada valor por omisión cuenta como rama; el cuerpo es una sola composición
export function ActionMenu({ label, icon = 'more_vert', items, menuLabel, text, busy = false, className, triggerText, scrollable = false }: ActionMenuProps) {
  const { open, toggle, close, pinContainer, pinButton, panelId, onKeyDown } = useDisclosure();
  const list = useRef<HTMLUListElement>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const [placement, setPlacement] = useState<MenuPlacement | null>(null);
  const pinBox = useCallback(
    (node: HTMLDivElement | null) => {
      box.current = node;
      pinContainer(node);
    },
    [pinContainer],
  );

  // Sin capa superior (jsdom): el menú que se desplaza se mide antes de pintar y de nuevo si cambia la ventana.
  useLayoutEffect(() => {
    if (!open || !scrollable || box.current === null) return;
    const anchor = box.current;
    const measure = (): void => setPlacement(placementFor(anchor.getBoundingClientRect()));
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open, scrollable]);

  // Capa superior: posición fija junto al disparador, medida antes de pintar y al desplazar o cambiar la ventana.
  const anchored = useAnchoredPopover(box, list, (anchor, menu) => fixedPlacementFor(anchor, menu.height, scrollable, triggerText !== undefined), {
    open,
    remeasureKey: `${String(scrollable)}|${triggerText ?? ''}`,
  });

  useEffect(() => {
    // El foco entra sin desplazar la página: el menú va en la capa superior con posición fija junto al disparador y ya cabe en la
    // ventana (se voltea si no cabe abajo). Desplazar al enfocar sacaba de la ventana el disparador y el menú con él (la opción
    // «Anulado» del estado del expediente quedaba fuera de la ventana en la E2E de accesibilidad).
    if (open) list.current?.querySelector<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])')?.focus({ preventScroll: true });
  }, [open]);

  function move(event: KeyboardEvent<HTMLUListElement>): void {
    moveMenuFocus(event, [...(list.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])') ?? [])]);
  }

  if (!items.some(isMenuItem)) return null;

  return (
    <div ref={pinBox} role="presentation" className={joinClasses('relative', className)} onKeyDown={onKeyDown}>
      <MenuTrigger
        pin={pinButton}
        label={label}
        icon={icon}
        text={text}
        triggerText={triggerText}
        busy={busy}
        open={open}
        panelId={panelId}
        onToggle={toggle}
      />
      {open && (
        // El teclado se resuelve en cada elemento del menú; este manejador solo mueve el foco entre ellos.
        <ul
          ref={list}
          id={panelId}
          role="menu"
          aria-label={menuLabel ?? label}
          popover="manual"
          onKeyDown={move}
          style={anchored ?? (scrollable && placement !== null ? { maxHeight: placement.maxHeight } : undefined)}
          className={joinClasses(
            'min-w-56 rounded-xs border-0 bg-surface-container py-2 text-on-surface shadow-level-2',
            anchored === undefined && 'absolute z-40',
            anchored === undefined && (scrollable && placement?.up === true ? 'bottom-full mb-1' : 'top-full mt-1'),
            anchored === undefined && (triggerText === undefined ? 'right-0' : 'left-0'),
            scrollable ? 'scrollbar-slim overflow-y-auto overscroll-contain' : 'overflow-visible',
          )}
        >
          {toBlocks(items).map((block) => {
            if (block.kind === 'divider') return <li key={block.id} role="separator" className="my-2 border-t border-outline-variant" />;
            const options = block.items.map((item) => <MenuOption key={item.id} item={item} panelId={panelId} onClose={close} />);
            if (block.section === null) return <Fragment key={block.id}>{options}</Fragment>;
            const titleId = `${panelId}-${block.section.id}-titulo`;
            return (
              <li key={block.id} role="none">
                <ul role="group" aria-labelledby={titleId}>
                  <li role="none" id={titleId} className="flex h-8 items-center px-4 text-title-small text-on-surface-variant">
                    {block.section.label}
                  </li>
                  {options}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
