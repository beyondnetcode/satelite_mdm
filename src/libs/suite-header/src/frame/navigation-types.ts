import type { IconName } from '@suite/ui';
import type { NavDestination, NavEntry, NavGroup, NavGroupItem, PrimaryAction } from '@suite/contracts';

/** Destino del riel con un icono de `@suite/ui`. */
export type SystemDestination = NavDestination<IconName>;
/** Destino dentro de un grupo del riel: su icono es opcional (ver `NavGroupItem`). */
export type SystemGroupItem = NavGroupItem<IconName>;
/** Grupo de destinos del riel. */
export type SystemGroup = NavGroup<IconName>;
/** Entrada del riel: un destino suelto o un grupo. */
export type SystemEntry = NavEntry<IconName>;
/** Acción principal del riel con un icono de `@suite/ui`. */
export type SystemPrimaryAction = PrimaryAction<IconName>;
