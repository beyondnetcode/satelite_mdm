import type { IconName } from './Icon.tsx';

/* Lo que admite un menú de `ActionMenu.tsx` y cómo se agrupa en bloques para pintarlo. */

export interface MenuItem {
  readonly id: string;
  readonly label: string;
  /** Icono inicial opcional del elemento (24 dp, M3). */
  readonly icon?: IconName;
  /**
   * Color del icono: con él, el icono va dentro de un círculo de color (p. ej. `bg-success-container
   * text-on-success-container`), para distinguir opciones de un vistazo (los estados de un flujo). El texto sigue diciendo
   * qué es cada opción: el color solo lo refuerza.
   */
  readonly iconTone?: string;
  readonly onSelect: () => void;
  /** `casilla`: elemento de selección múltiple (menú «Columnas»); no cierra el menú al elegirlo. */
  readonly type?: 'action' | 'checkbox';
  readonly checked?: boolean;
  readonly disabled?: boolean;
  /** Un elemento deshabilitado siempre dice por qué (UX-SIL-001 §3.6). */
  readonly reason?: string;
  /** Segunda línea del elemento (p. ej. el perfil de un usuario de prueba); se anuncia como descripción, no como nombre. */
  readonly description?: string;
}

/** Divisor de 1 dp entre grupos del menú (M3). Es un `separator`: no recibe el foco y las flechas lo saltan. */
export interface MenuDivider {
  readonly type: 'divider';
  readonly id: string;
}

/**
 * Título de sección: rotula los elementos que lo siguen, hasta el próximo título o divisor. Se pinta como un grupo
 * (`role="group"`) con ese nombre, así que el lector anuncia la sección al entrar en ella. No recibe el foco.
 */
export interface MenuSection {
  readonly type: 'section';
  readonly id: string;
  readonly label: string;
}

/** Lo que admite un menú: elementos y, opcionalmente, divisores y títulos de sección. */
export type MenuEntry = MenuItem | MenuDivider | MenuSection;

export const isMenuItem = (entry: MenuEntry): entry is MenuItem => entry.type !== 'divider' && entry.type !== 'section';

/** El menú en bloques: un divisor, o unos elementos con su sección (o sin ella si no la hay). */
export type MenuBlock =
  | { readonly kind: 'divider'; readonly id: string }
  | { readonly kind: 'items'; readonly id: string; readonly section: MenuSection | null; readonly items: MenuItem[] };

export function toBlocks(entries: readonly MenuEntry[]): MenuBlock[] {
  const blocks: MenuBlock[] = [];
  for (const entry of entries) {
    const last = blocks.at(-1);
    if (entry.type === 'divider') blocks.push({ kind: 'divider', id: entry.id });
    else if (entry.type === 'section') blocks.push({ kind: 'items', id: entry.id, section: entry, items: [] });
    else if (last?.kind === 'items') last.items.push(entry);
    else blocks.push({ kind: 'items', id: entry.id, section: null, items: [entry] });
  }
  return blocks;
}
