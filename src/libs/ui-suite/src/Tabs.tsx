import { useId, useRef, type KeyboardEvent } from 'react';
import { Badge } from './Badge.tsx';
import { Icon } from './Icon.tsx';
import { joinClasses } from './join-classes.ts';

export interface TabItem {
  readonly id: string;
  readonly label: string;
  /** Contador entre paréntesis en la etiqueta: «Por atender (12)». */
  readonly count?: number | string;
  /** Insignia numérica (observaciones abiertas). */
  readonly badge?: number;
  /** La pestaña tiene errores: se marca con un icono y el color de error (formularios por secciones). */
  readonly invalid?: boolean;
  /**
   * Campos obligatorios por completar, en tono neutro (no es un error): un formulario que todavía no se intentó guardar dice
   * cuánto falta sin marcarlo en rojo. No se muestra junto a `invalid`.
   */
  readonly pending?: number;
  /** Id del panel que controla; sin él, el panel único de `panelId(baseId)`. */
  readonly controls?: string;
  /** Número de orden que antecede a la etiqueta en las pestañas verticales (formularios por secciones). */
  readonly number?: number;
}

interface TabsProps {
  readonly label: string;
  readonly items: readonly TabItem[];
  readonly value: string;
  readonly onChange: (id: string) => void;
  /** Identificadores estables para enlazar cada pestaña con su panel. */
  readonly baseId: string;
  readonly className?: string;
  /**
   * Pestañas fijas de M3: reparten el ancho según su etiqueta (nunca menos que su palabra más larga), que puede ocupar dos líneas, para que
   * todas quepan sin desplazamiento oculto (en `compact`). Sin ella son desplazables.
   */
  readonly fixed?: boolean;
  /**
   * `vertical`: una lista de pestañas apiladas (barra lateral), con ↑/↓ en vez de ←/→; la activa se resalta con el
   * contenedor secundario de M3 en vez del indicador inferior. Por defecto, horizontales.
   */
  readonly orientation?: 'horizontal' | 'vertical';
  /** Centra las pestañas horizontales bajo la línea divisoria; si no caben, se desplazan. */
  readonly centered?: boolean;
}

export function tabId(baseId: string, id: string): string {
  return `${baseId}-pestana-${id}`;
}

export function panelId(baseId: string): string {
  return `${baseId}-panel`;
}

/** Las clases de una pestaña: horizontal (indicador inferior) o vertical (contenedor secundario de M3 si está activa). */
function tabClasses(item: TabItem, active: boolean, vertical: boolean, fixed: boolean): string {
  const layout = vertical
    ? 'min-h-12 w-full gap-3 rounded-sm px-3 text-left text-body-large'
    : joinClasses(
        'justify-center text-title-small',
        fixed ? 'min-h-12 flex-auto px-1 py-2 text-center' : 'h-12 min-w-24 shrink-0 px-4 whitespace-nowrap',
      );
  const ink = active ? (vertical ? 'text-on-secondary-container' : 'text-primary') : vertical ? 'text-on-surface' : 'text-on-surface-variant';
  return joinClasses(
    // `focus-ring-inset`: la lista desplaza en horizontal y recortaría el anillo exterior (WCAG 2.4.7).
    'state-layer focus-ring-inset relative flex cursor-pointer items-center gap-2',
    layout,
    vertical && active && 'bg-secondary-container text-body-large-emphasized',
    item.invalid === true ? 'text-error' : ink,
  );
}

/** Los obligatorios por completar de una pestaña, en tono neutro (no es un error); sin pendientes, nada. */
function PendingCount({ count }: { readonly count: number }) {
  if (count <= 0) return null;
  return (
    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-surface-container-highest px-1 text-label-small text-on-surface-variant">
      <span className="sr-only">, </span>
      {count}
      <span className="sr-only">{count === 1 ? ' pendiente' : ' pendientes'}</span>
    </span>
  );
}

/** Lo de dentro de una pestaña: número o icono de error (vertical), etiqueta, contador, insignia e indicador. */
function TabContent({ item, active, vertical }: { readonly item: TabItem; readonly active: boolean; readonly vertical: boolean }) {
  const invalid = item.invalid === true;
  return (
    <>
      {vertical && (
        <span className="flex size-6 shrink-0 items-center justify-center">
          {invalid ? (
            <Icon name="error" className="size-5" />
          ) : (
            <span className={joinClasses('text-body-small tabular-nums', active ? 'text-on-secondary-container' : 'text-on-surface-variant')}>
              {item.number}
            </span>
          )}
        </span>
      )}
      {!vertical && invalid && <Icon name="error" className="size-4.5" />}
      {item.label}
      {invalid && <span className="sr-only">, con errores</span>}
      {item.count !== undefined && ` (${item.count})`}
      {item.badge !== undefined && item.badge > 0 && (
        <Badge>
          <span className="sr-only">, </span>
          {item.badge}
          <span className="sr-only"> abiertas</span>
        </Badge>
      )}
      {!invalid && <PendingCount count={item.pending ?? 0} />}
      {active && !vertical && (
        <span aria-hidden="true" className={joinClasses('absolute inset-x-2 bottom-0 h-0.75 rounded-t-full', invalid ? 'bg-error' : 'bg-primary')} />
      )}
    </>
  );
}

/**
 * Pestañas primarias de M3 con el patrón de teclado del APG: flechas, Inicio y Fin mueven y
 * activan; solo la pestaña activa está en el orden de tabulación. Desplazables si no caben.
 */
export function Tabs({ label, items, value, onChange, baseId, className, fixed = false, orientation = 'horizontal', centered = false }: TabsProps) {
  const vertical = orientation === 'vertical';
  const list = useRef<HTMLDivElement>(null);
  const labelId = useId();

  function targetIndex(key: string, current: number): number | null {
    switch (key) {
      case vertical ? 'ArrowDown' : 'ArrowRight':
        return (current + 1) % items.length;
      case vertical ? 'ArrowUp' : 'ArrowLeft':
        return (current - 1 + items.length) % items.length;
      case 'Home':
        return 0;
      case 'End':
        return items.length - 1;
      default:
        return null;
    }
  }

  function onPress(event: KeyboardEvent<HTMLButtonElement>): void {
    const index = targetIndex(
      event.key,
      items.findIndex((item) => item.id === value),
    );
    const destination = index === null ? undefined : items[index];
    if (destination === undefined) return;
    event.preventDefault();
    onChange(destination.id);
    list.current?.querySelector<HTMLElement>(`[id="${tabId(baseId, destination.id)}"]`)?.focus();
  }

  return (
    <div className={joinClasses('relative', vertical ? 'rounded-md bg-surface-container-low p-2' : 'border-b border-outline-variant', className)}>
      <span id={labelId} className="sr-only">
        {label}
      </span>
      <div
        ref={list}
        role="tablist"
        aria-labelledby={labelId}
        aria-orientation={vertical ? 'vertical' : undefined}
        className={vertical ? 'flex flex-col' : joinClasses('flex overflow-x-auto overscroll-x-contain no-scrollbar', centered && 'mx-auto w-fit max-w-full')}
      >
        {items.map((item) => {
          const active = item.id === value;
          return (
            <button
              key={item.id}
              id={tabId(baseId, item.id)}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={item.controls ?? panelId(baseId)}
              tabIndex={active ? 0 : -1}
              onClick={() => {
                onChange(item.id);
              }}
              onKeyDown={onPress}
              className={tabClasses(item, active, vertical, fixed)}
            >
              <TabContent item={item} active={active} vertical={vertical} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
