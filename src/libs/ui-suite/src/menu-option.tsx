import { Icon } from './Icon.tsx';
import type { MenuItem } from './menu-entries.ts';

/* Un elemento de `ActionMenu`: solo presentación. */

interface MenuOptionProps {
  readonly item: MenuItem;
  readonly panelId: string;
  readonly onClose: () => void;
}

/** Un elemento del menú: acción o casilla, con su descripción y, si está deshabilitado, su motivo. */
export function MenuOption({ item, panelId, onClose }: MenuOptionProps) {
  const checkbox = item.type === 'checkbox';
  const disabled = item.disabled === true;
  return (
    <li role="none">
      <button
        type="button"
        role={checkbox ? 'menuitemcheckbox' : 'menuitem'}
        aria-checked={checkbox ? item.checked === true : undefined}
        aria-disabled={disabled ? true : undefined}
        aria-labelledby={item.description === undefined ? undefined : `${panelId}-${item.id}-nombre`}
        aria-describedby={describedBy(panelId, item, disabled)}
        tabIndex={-1}
        onClick={() => {
          if (disabled) return;
          item.onSelect();
          if (!checkbox) onClose();
        }}
        className="state-layer group flex min-h-12 w-full cursor-pointer items-center gap-3 px-4 text-left text-label-large text-on-surface aria-disabled:cursor-not-allowed aria-disabled:text-on-surface/38"
      >
        {checkbox && <span className="flex size-5 items-center justify-center">{item.checked === true && <Icon name="check" className="size-5" />}</span>}
        {item.icon !== undefined &&
          (item.iconTone === undefined ? (
            <Icon name={item.icon} className="size-6 shrink-0 text-on-surface-variant" />
          ) : (
            <span aria-hidden="true" className={`flex size-6 shrink-0 items-center justify-center rounded-full group-aria-disabled:opacity-38 ${item.iconTone}`}>
              {/* `!`: el icono trae `size-6` y aquí va más pequeño, dentro del círculo. */}
              <Icon name={item.icon} className="size-3!" />
            </span>
          ))}
        <span className="flex flex-col">
          <span id={`${panelId}-${item.id}-nombre`}>{item.label}</span>
          {item.description !== undefined && (
            <span id={`${panelId}-${item.id}-descripcion`} className="text-body-small text-on-surface-variant">
              {item.description}
            </span>
          )}
          {disabled && item.reason !== undefined && (
            <span id={`${panelId}-${item.id}-razon`} className="text-body-small text-on-surface-variant">
              {item.reason}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

/** Descripción y razón de un elemento, en `aria-describedby`. */
function describedBy(panelId: string, item: MenuItem, disabled: boolean): string | undefined {
  const ids = [
    item.description === undefined ? null : `${panelId}-${item.id}-descripcion`,
    disabled && item.reason !== undefined ? `${panelId}-${item.id}-razon` : null,
  ].filter((id) => id !== null);
  return ids.length === 0 ? undefined : ids.join(' ');
}
