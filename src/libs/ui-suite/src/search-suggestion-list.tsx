/* eslint-disable jsx-a11y/no-noninteractive-element-to-interactive-role -- patrón combobox del APG: la lista es un ul con role listbox y options; no hay elemento nativo equivalente */
import { Icon } from './Icon.tsx';
import { joinClasses } from './join-classes.ts';
import type { SearchSuggestion, SearchSuggestions } from './search-bar-types.ts';
import { UI_TEXTS } from './ui-texts.ts';

/* Lista de sugerencias de la search bar y contenido de la search view (`SearchBar.tsx`): solo presentación. */

/** La etiqueta con el tramo que coincide con lo escrito en `body-large-emphasized`, sin distinguir mayúsculas. */
function Highlighted({ label, match }: { readonly label: string; readonly match: string | undefined }) {
  if (match === undefined || match === '' || !label.toUpperCase().startsWith(match.toUpperCase())) return label;
  return (
    <>
      <span className="text-body-large-emphasized">{label.slice(0, match.length)}</span>
      {label.slice(match.length)}
    </>
  );
}

export interface SuggestionListProps {
  readonly id: string;
  readonly label: string;
  /** Vacía: la lista existe (el campo la controla) pero está oculta. */
  readonly items: readonly SearchSuggestion[];
  readonly active: SearchSuggestion | undefined;
  readonly optionId: (item: SearchSuggestion) => string;
  readonly onChoose: (item: SearchSuggestion) => void;
}

export function SuggestionList({ id, label, items, active, optionId, onChoose }: SuggestionListProps) {
  return (
    <ul id={id} role="listbox" aria-label={label} hidden={items.length === 0}>
      {items.map((item) => (
        // Las opciones se manejan desde el campo (`aria-activedescendant`); el ratón solo las elige.
        <li
          key={item.id}
          id={optionId(item)}
          role="option"
          tabIndex={-1}
          aria-selected={item === active}
          onMouseDown={(event) => {
            event.preventDefault();
            onChoose(item);
          }}
          className={joinClasses(
            // La activa lleva además un borde izquierdo de 3 dp en `secondary`: no se distingue solo por el color (WCAG 1.4.1).
            'state-layer flex min-h-12 cursor-pointer items-center gap-3 border-l-3 py-2 pr-4 pl-3.25 text-on-surface',
            item === active ? 'border-secondary bg-on-surface/10' : 'border-transparent',
            item.separated === true && 'border-t border-t-outline-variant',
          )}
        >
          {item.icon !== undefined && <Icon name={item.icon} className="shrink-0 text-on-surface-variant" />}
          <span className="flex min-w-0 flex-col">
            <span className="text-body-large">
              <Highlighted label={item.label} match={item.match} />
            </span>
            {item.supportText !== undefined && <span className="text-body-small text-on-surface-variant">{item.supportText}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

interface PanelProps extends SuggestionListProps {
  readonly suggestions: SearchSuggestions | null;
}

/** Contenido de la search view: espera, título con su acción, la lista y la nota de estado. */
export function SearchViewPanel({ suggestions, ...list }: PanelProps) {
  const note = suggestions?.note;
  return (
    // El panel no es un control: solo evita que pulsar en él saque el foco del campo (que lo cerraría).
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div className="flex flex-col pb-2" onMouseDown={(event) => event.preventDefault()}>
      <div aria-hidden="true" className="h-1 overflow-hidden">
        {suggestions?.loading === true && <div className="indeterminate-animation h-full w-2/5 bg-primary" />}
      </div>
      {suggestions?.title !== undefined && (
        <div className="flex min-h-10 items-center justify-between gap-2 px-4">
          <h3 className="text-title-small text-on-surface-variant">{suggestions.title}</h3>
          {suggestions.action}
        </div>
      )}
      <SuggestionList {...list} label={suggestions?.title ?? list.label} />
      {note !== undefined && (
        <p className={joinClasses('flex items-start gap-1 px-4 py-3 text-body-medium', suggestions?.noteTone === 'error' ? 'text-error' : 'text-on-surface-variant')}>
          {suggestions?.noteTone === 'error' && <Icon name="error" className="size-4 shrink-0" />}
          {note}
        </p>
      )}
    </div>
  );
}

/** Lo que anuncia la región en vivo de la search view. */
export function announcementOf(suggestions: SearchSuggestions | null): string {
  if (suggestions === null) return '';
  const count = suggestions.items.length;
  return suggestions.announcement ?? suggestions.note ?? UI_TEXTS.results(count);
}

/** La región en vivo de la search view: siempre montada, para que el lector la conozca antes del primer cambio. */
export function Announcer({ text }: { readonly text: string }) {
  return (
    <p role="status" className="sr-only">
      {text}
    </p>
  );
}
