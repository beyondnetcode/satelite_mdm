import { useId, useState, type SyntheticEvent } from 'react';
import { IconButton } from './Button.tsx';
import { Icon } from './Icon.tsx';
import { Badge } from './Badge.tsx';
import { joinClasses } from './join-classes.ts';
import { ModalDialog } from './ModalDialog.tsx';
import { useWindowSizeClass } from './use-window-size-class.ts';
import type { SearchBarProps as Props, SearchOptionsTrigger, SearchSuggestion } from './search-bar-types.ts';
import { useSearchCombobox, type Combobox } from './use-search-combobox.ts';
import { Announcer, SearchViewPanel, SuggestionList, announcementOf, type SuggestionListProps } from './search-suggestion-list.tsx';
import { UI_TEXTS } from './ui-texts.ts';

export type { SearchOptionsTrigger, SearchOutcome, SearchSuggestion, SearchSuggestions } from './search-bar-types.ts';

/** Clase del alto visible de la barra: el token de 48 dp o, pedido expresamente, los 56 dp de M3. */
function barHeightClass(height: 48 | 56 = 48): string {
  return height === 56 ? 'h-14' : 'h-search';
}

/** Atributos del combobox del APG; ninguno si la barra no sugiere (es un `searchbox`). */
function comboboxProps(enabled: boolean, listId: string, expanded: boolean, activeId: string | undefined) {
  if (!enabled) return { type: 'search' } as const;
  return {
    type: 'text',
    role: 'combobox',
    'aria-expanded': expanded,
    'aria-controls': listId,
    'aria-autocomplete': 'list',
    'aria-activedescendant': activeId,
  } as const;
}

/** El botón `tune` con la insignia de criterios aplicados (leída en su nombre, no en la insignia). */
function OptionsButton({ trigger, onOpen }: { readonly trigger: SearchOptionsTrigger; readonly onOpen: () => void }) {
  return (
    <span className="relative inline-flex">
      <IconButton aria-label={trigger.label} aria-haspopup="dialog" aria-expanded={trigger.expanded} onClick={onOpen}>
        <Icon name="tune" />
      </IconButton>
      {trigger.applied > 0 && (
        <Badge aria-hidden="true" className="pointer-events-none absolute top-1.5 right-1.5">
          {trigger.applied}
        </Badge>
      )}
    </span>
  );
}

interface FieldProps {
  readonly props: Props;
  readonly combobox: Combobox;
  readonly id: string;
  readonly listId: string;
  readonly optionId: (item: SearchSuggestion) => string;
  /** Dentro del diálogo de `compact`: borrar no busca y el foco entra en el campo. */
  readonly inDialog: boolean;
}

/** El campo con su icono, su etiqueta oculta y el botón de borrar. */
function SearchField({ props, combobox, id, listId, optionId, inDialog }: FieldProps) {
  const { label, placeholder = label, maxLength = 200, spellCheck, suggest, searchView = false, describedBy } = props;
  const { activeItem } = combobox;
  return (
    <>
      <Icon name="search" className="text-on-surface-variant" />
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        {...comboboxProps(suggest !== undefined, listId, combobox.items.length > 0, activeItem === undefined ? undefined : optionId(activeItem))}
        {...(inDialog ? { 'data-autofocus': '' } : {})}
        aria-describedby={describedBy}
        value={combobox.typed}
        maxLength={maxLength}
        autoComplete="off"
        spellCheck={spellCheck}
        placeholder={placeholder}
        onChange={(event) => {
          combobox.write(event.target.value);
          combobox.show(true);
        }}
        onFocus={searchView ? () => combobox.show(true) : undefined}
        onClick={searchView ? () => combobox.show(true) : undefined}
        onBlur={inDialog ? undefined : () => combobox.show(false)}
        onKeyDown={combobox.onKeyDown}
        className="h-full min-w-0 flex-1 bg-transparent px-2 text-body-large text-on-surface placeholder:text-on-surface-variant focus:outline-none"
      />
      {combobox.typed !== '' && (
        <IconButton
          aria-label={UI_TEXTS.clearSearch}
          onClick={() => {
            combobox.write('');
            if (inDialog) return;
            combobox.show(false);
            props.onSearch('');
          }}
        >
          <Icon name="close" />
        </IconButton>
      )}
    </>
  );
}

interface ViewProps {
  readonly props: Props;
  readonly combobox: Combobox;
}

function useIds() {
  const id = useId();
  return { id, listId: `${id}-sugerencias`, optionId: (item: SearchSuggestion): string => `${id}-opcion-${item.id}` };
}

/** Envío del `<form>` de la barra: lanza la sugerencia activa o busca el texto, sin recargar la página. */
function submitHandler(combobox: Combobox) {
  return (event: SyntheticEvent<HTMLElement>): void => {
    event.preventDefault();
    combobox.submit();
  };
}

/** La lista que flota bajo la barra acoplada: la search view o, sin ella, la lista simple de sugerencias. */
function DockedList({ list, combobox, searchView, viewOpen }: { readonly list: SuggestionListProps; readonly combobox: Combobox; readonly searchView: boolean; readonly viewOpen: boolean }) {
  if (searchView) {
    return (
      <div hidden={!viewOpen} className="absolute top-full right-0 left-0 z-30 max-h-96 overflow-y-auto rounded-b-xl bg-surface-container-high shadow-level-2">
        <SearchViewPanel {...list} suggestions={combobox.suggestions} />
      </div>
    );
  }
  return (
    <div hidden={combobox.items.length === 0} className="absolute top-full right-0 left-0 z-30 mt-1 rounded-xs bg-surface-container py-2 shadow-level-2">
      <SuggestionList {...list} />
    </div>
  );
}

/** La barra acoplada (`medium` o más, o sin search view): la lista flota bajo ella. */
function DockedSearch({ props, combobox }: ViewProps) {
  const ids = useIds();
  const { label, height, suggest, options, searchView = false, nested = false } = props;
  const viewOpen = searchView && combobox.open;
  const list = { id: ids.listId, label, items: combobox.items, active: combobox.activeItem, optionId: ids.optionId, onChoose: combobox.choose };
  // Anidada en un formulario, Intro la atiende el campo (`onKeyDown`): un `<form>` dentro de otro no es válido.
  const Container = nested ? 'div' : 'form';
  return (
    <Container role="search" aria-label={label} onSubmit={nested ? undefined : submitHandler(combobox)} className="relative">
      <div
        className={joinClasses(
          'flex items-center gap-1 bg-surface-container-high pr-1 pl-4 focus-ring-within',
          barHeightClass(height),
          viewOpen ? 'rounded-t-xl' : 'rounded-full',
        )}
      >
        <SearchField props={props} combobox={combobox} {...ids} inDialog={false} />
        {options !== undefined && (
          <OptionsButton
            trigger={options}
            onOpen={() => {
              combobox.show(false);
              options.onOpen();
            }}
          />
        )}
      </div>
      {searchView && <Announcer text={viewOpen ? announcementOf(combobox.suggestions) : ''} />}
      {suggest !== undefined && <DockedList list={list} combobox={combobox} searchView={searchView} viewOpen={viewOpen} />}
    </Container>
  );
}

/**
 * `compact` con search view: la barra es un botón que abre la vista a pantalla completa; «Opciones de búsqueda» queda
 * al final, fuera del botón. Dentro, el campo es el mismo combobox (flechas e Intro); `Escape` cierra el diálogo.
 */
function CompactSearch({ props, combobox, dialogOpen, setDialogOpen }: ViewProps & { readonly dialogOpen: boolean; readonly setDialogOpen: (open: boolean) => void }) {
  const ids = useIds();
  const { label, placeholder = label, value, options, height } = props;
  return (
    <>
      <div className={joinClasses('flex items-center rounded-full bg-surface-container-high pr-1', barHeightClass(height))}>
        <button
          type="button"
          onClick={() => setDialogOpen(true)}
          aria-haspopup="dialog"
          className="state-layer flex h-full min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-l-full pr-3 pl-4 text-left text-body-large"
        >
          <Icon name="search" className="text-on-surface-variant" />
          <span className={joinClasses('min-w-0 flex-1 truncate', value === '' && 'text-on-surface-variant')}>
            <span className="sr-only">{label}. </span>
            {value === '' ? placeholder : value}
          </span>
        </button>
        {options !== undefined && <OptionsButton trigger={options} onOpen={options.onOpen} />}
      </div>
      <ModalDialog variant="full-screen" title={label} open={dialogOpen} onClose={() => setDialogOpen(false)}>
        {dialogOpen && (
          <form
            role="search"
            aria-label={label}
            onSubmit={(event) => {
              event.preventDefault();
              if (combobox.submit()) setDialogOpen(false);
            }}
            className="-mx-2 flex flex-col"
          >
            <div className={joinClasses('flex items-center gap-1 rounded-full bg-surface-container-high pr-1 pl-4 focus-ring-within', barHeightClass(height))}>
              <SearchField props={props} combobox={combobox} {...ids} inDialog />
            </div>
            <Announcer text={announcementOf(combobox.suggestions)} />
            <SearchViewPanel
              id={ids.listId}
              label={label}
              items={combobox.items}
              active={combobox.activeItem}
              optionId={ids.optionId}
              onChoose={(item) => {
                combobox.choose(item);
                setDialogOpen(false);
              }}
              suggestions={combobox.suggestions}
            />
          </form>
        )}
      </ModalDialog>
    </>
  );
}

/**
 * Search bar de M3 (forma `full`, `surface-container-high`, 48 dp por D-994 §3), control estándar de la suite (D-050): la usan MDM, SIL y
 * cualquier otro bloque, y es neutral al contexto —la pantalla le da sus sugerencias, recientes, notas y opciones—.
 * Busca al enviar (Intro), no con cada tecla. Con `suggest` es un combobox del APG: flechas arriba y abajo recorren las
 * sugerencias (`aria-activedescendant`, el foco no sale del campo), `Enter` lanza la activa y `Escape` cierra la lista
 * y, si ya estaba cerrada, borra lo escrito. Con `searchView` es la search view de M3 (UX-SIL-001 §3.2). Con `options`,
 * el botón `tune` abre la búsqueda avanzada de la pantalla (patrón de búsqueda minimalista, UI-MDM-001 §3.2).
 */
export function SearchBar(props: Props) {
  const compactView = useWindowSizeClass() === 'compact' && props.searchView === true;
  const [dialogOpen, setDialogOpen] = useState(false);
  const combobox = useSearchCombobox(props, compactView && dialogOpen);
  return compactView ? (
    <CompactSearch props={props} combobox={combobox} dialogOpen={dialogOpen} setDialogOpen={setDialogOpen} />
  ) : (
    <DockedSearch props={props} combobox={combobox} />
  );
}
