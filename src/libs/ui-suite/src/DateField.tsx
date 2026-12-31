/* eslint-disable complexity, jsx-a11y/no-noninteractive-element-interactions -- selector de fecha de M3: un solo componente con el campo, el calendario y los dos modos (acoplado y modal) */
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { revealWhenShown } from './reveal.tsx';
import { announceFieldEdited } from './patterns/ErrorSummary.tsx';
import { IconButton, Button } from './Button.tsx';
import { ModalDialog } from './ModalDialog.tsx';
import { FieldError } from './FieldError.tsx';
import { Icon } from './Icon.tsx';
import {
  toIsoDate,
  dayOfWeek,
  daysOfMonth,
  today,
  editTypedDate,
  readIsoDate,
  sameDay,
  displayDate,
  addDays,
  addMonths,
  type CivilDay,
} from './dates.ts';
import { RequiredMark } from './Fields.tsx';
import { joinClasses } from './join-classes.ts';
import { useWindowSizeClass } from './use-window-size-class.ts';
import { useDisclosure } from './use-disclosure.ts';
import { UI_TEXTS } from './ui-texts.ts';
import { intlLocale } from './i18n.tsx';

/** Lo que se dice al momento si las ocho cifras no forman una fecha real. */

// Nombres de mes y día en el idioma actual (G-703): el formateador se crea al pintar, no al cargar el módulo.
const monthName = (): Intl.DateTimeFormat => new Intl.DateTimeFormat(intlLocale(), { month: 'long', timeZone: 'UTC' });
const longDayName = (): Intl.DateTimeFormat =>
  new Intl.DateTimeFormat(intlLocale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function monthText(date: CivilDay): string {
  return UI_TEXTS.date.month(monthName().format(new Date(Date.UTC(date.year, date.month - 1, 1))), date.year);
}

interface CalendarProps {
  readonly selected: CivilDay | null;
  readonly initial: CivilDay;
  readonly onChoose: (date: CivilDay) => void;
  readonly label: string;
  /** Primer día que se puede elegir (`AAAA-MM-DD`); los anteriores se ven atenuados y no se eligen. */
  readonly min?: string | undefined;
  /**
   * Medidas de `md.comp.date-picker.docked`: celdas de 48 dp y cabecera de 64 dp. Reserva seis semanas, para que el panel no cambie
   * de alto al pasar de mes. Sin él, las del modal: celdas de 40 dp, que caben en una ventana `compact`.
   */
  readonly docked?: boolean;
}

/** Filas de la rejilla acoplada: el mes más largo ocupa seis semanas. */
const DOCKED_CELLS = 6 * 7;

/**
 * Rejilla de un mes (selector de fecha de M3). Una sola celda está en el orden de tabulación; las
 * flechas se mueven por días y semanas, `RePág` y `AvPág` por meses. Cada día se lee entero: «martes,
 * 13 de octubre de 2026».
 */
function Calendar({ selected, initial, onChoose, label, min, docked = false }: CalendarProps) {
  const [focus, setFocus] = useState<CivilDay>(selected ?? initial);
  const current = today();
  const grid = useRef<HTMLDivElement>(null);
  const [moved, setMoved] = useState(false);
  const first: CivilDay = { year: focus.year, month: focus.month, day: 1 };
  const filled = dayOfWeek(first);
  const days = daysOfMonth(focus.year, focus.month);

  // Tras moverse con el teclado, el foco acompaña a la celda activa (el DOM es un sistema externo).
  useEffect(() => {
    if (moved) grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  }, [focus, moved]);

  function onPress(event: KeyboardEvent<HTMLDivElement>): void {
    const steps: Record<string, CivilDay> = {
      ArrowLeft: addDays(focus, -1),
      ArrowRight: addDays(focus, 1),
      ArrowUp: addDays(focus, -7),
      ArrowDown: addDays(focus, 7),
      PageUp: addMonths(focus, -1),
      PageDown: addMonths(focus, 1),
      Home: addDays(focus, -dayOfWeek(focus)),
      End: addDays(focus, 6 - dayOfWeek(focus)),
    };
    const next = steps[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setMoved(true);
    setFocus(next);
  }

  return (
    <div className={joinClasses('flex flex-col', !docked && 'gap-2')}>
      <div className={joinClasses('flex items-center justify-between', docked && 'h-16')}>
        <IconButton aria-label={UI_TEXTS.date.previousMonth} onClick={() => setFocus(addMonths(focus, -1))}>
          <Icon name="navigate_before" />
        </IconButton>
        <p aria-live="polite" className="text-title-small first-letter:uppercase">
          {monthText(focus)}
        </p>
        <IconButton aria-label={UI_TEXTS.date.nextMonth} onClick={() => setFocus(addMonths(focus, 1))}>
          <Icon name="navigate_next" />
        </IconButton>
      </div>
      {/* Cada día es un botón con su fecha completa; el teclado entre días lo resuelve `alPulsar`. */}
      <div ref={grid} role="group" aria-label={`${label}: ${monthText(focus)}`} onKeyDown={onPress} className={joinClasses('grid grid-cols-7', !docked && 'gap-y-1')}>
        {UI_TEXTS.date.shortDays.map((name, i) => (
          <span key={i} aria-hidden="true" className={joinClasses('flex items-center justify-center text-on-surface-variant', docked ? 'h-12 text-body-large' : 'h-8 text-body-small')}>
            {name}
          </span>
        ))}
        {Array.from({ length: filled }, (_, i) => (
          <span key={`v${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const day: CivilDay = { year: focus.year, month: focus.month, day: i + 1 };
          const chosen = sameDay(day, selected);
          const focusable = sameDay(day, focus);
          const blocked = min !== undefined && toIsoDate(day) < min;
          return (
            <span key={day.day} className={joinClasses('flex items-center justify-center', docked && 'h-12')}>
              <button
                type="button"
                tabIndex={focusable ? 0 : -1}
                aria-label={longDayName().format(new Date(Date.UTC(day.year, day.month - 1, day.day)))}
                aria-pressed={chosen}
                aria-current={sameDay(day, current) ? 'date' : undefined}
                aria-disabled={blocked ? true : undefined}
                onClick={() => {
                  if (!blocked) onChoose(day);
                }}
                className={joinClasses(
                  'state-layer target-48 flex size-10 cursor-pointer items-center justify-center rounded-full tabular-nums',
                  // El círculo mide 40 dp en los dos; en el acoplado, lo que se pulsa es la celda entera de 48 dp.
                  docked ? 'text-body-large after:-mx-1' : 'text-body-medium',
                  chosen
                    ? 'bg-primary text-on-primary'
                    : blocked
                      ? 'cursor-not-allowed text-on-surface/38'
                      : sameDay(day, current)
                        ? 'border border-primary text-primary'
                        : 'text-on-surface',
                )}
              >
                {day.day}
              </button>
            </span>
          );
        })}
        {docked && Array.from({ length: DOCKED_CELLS - filled - days }, (_, i) => <span key={`f${i}`} className="h-12" />)}
      </div>
    </div>
  );
}

interface DateFieldProps {
  readonly label: string;
  readonly name?: string;
  /** `AAAA-MM-DD`, o el texto escrito si aún no es una fecha válida (así el validador lo rechaza con su mensaje). */
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (value: string) => void;
  readonly required?: boolean;
  /** Primer día que ofrece el calendario (`AAAA-MM-DD`); lo escrito a mano lo revisa el validador. */
  readonly min?: string | undefined;
  readonly error?: string | undefined;
  readonly help?: string | undefined;
  readonly fieldId?: string;
  readonly changed?: boolean;
  readonly className?: string;
  /** Con `''`, el campo recibe el foco al abrirse el `ModalDialog` que lo contiene (como en `TextField`). */
  readonly 'data-autofocus'?: string | undefined;
}

/**
 * Ref del panel acoplado. Nace alineado al inicio del campo; si así se saldría por la derecha de la ventana (un campo en la
 * última columna), se alinea al final. Después, se desplaza lo justo para que se vea entero.
 */
function placeDocked(panel: HTMLElement | null): void {
  if (panel !== null && panel.getBoundingClientRect().right > document.documentElement.clientWidth) {
    panel.classList.replace('left-0', 'right-0');
  }
  revealWhenShown(panel);
}

/**
 * Campo de fecha con el selector de fecha de M3 (UX-SIL-001 §3.6): escritura directa en
 * `dd/mm/aaaa` y selector acoplado desde `medium` o modal en `compact`. El valor es una fecha civil
 * `AAAA-MM-DD`, sin zona horaria. El formato lo fija SIL, no el idioma del navegador.
 */
export function DateField({
  label,
  name,
  value,
  defaultValue = '',
  onValueChange,
  required = false,
  min,
  error,
  help,
  fieldId,
  changed = false,
  className,
  'data-autofocus': autofocus,
}: DateFieldProps) {
  const autoId = useId();
  const id = fieldId ?? autoId;
  const supportingTextId = `${id}-apoyo`;
  const [internal, setInternal] = useState(defaultValue);
  const current = value ?? internal;
  const sizeClass = useWindowSizeClass();
  const modal = sizeClass === 'compact';
  const { open: dockedOpen, toggle, close, pinContainer, pinButton, panelId, onKeyDown } = useDisclosure();
  const [dialog, setDialog] = useState(false);
  const [tentative, setTentative] = useState<CivilDay | null>(null);
  const selected = readIsoDate(current);
  // Ocho cifras que no forman una fecha real (`31/02/2026`) se marcan al momento, sin esperar a guardar.
  const impossible = current.replace(/\D/g, '').length === 8 && selected === null;
  const shownError = error !== undefined && error !== '' ? error : impossible ? UI_TEXTS.date.impossible : undefined;
  const hasError = shownError !== undefined;
  const inputRef = useRef<HTMLInputElement>(null);
  // El cursor tras reformatear lo escrito: React pone el valor nuevo y aquí se devuelve el cursor a su sitio.
  const caretRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    const input = inputRef.current;
    const caret = caretRef.current;
    if (input === null || caret === null || document.activeElement !== input) return;
    caretRef.current = null;
    input.setSelectionRange(caret, caret);
  });

  function change(nextValue: string): void {
    setInternal(nextValue);
    onValueChange?.(nextValue);
    announceFieldEdited(document.getElementById(id));
  }

  function openPanel(): void {
    if (modal) {
      setTentative(selected);
      setDialog(true);
    } else {
      toggle();
    }
  }

  return (
    <div className={joinClasses('relative flex min-w-0 flex-col gap-1', className)}>
      <div ref={pinContainer} role="presentation" className="relative" onKeyDown={onKeyDown}>
        {name !== undefined && <input type="hidden" name={name} value={current} />}
        <input
          id={id}
          type="text"
          ref={inputRef}
          inputMode="numeric"
          autoComplete="off"
          placeholder={UI_TEXTS.date.placeholder}
          aria-required={required}
          aria-invalid={hasError ? true : undefined}
          aria-describedby={hasError || help !== undefined ? supportingTextId : undefined}
          data-changed={changed ? '' : undefined}
          data-autofocus={autofocus}
          value={displayDate(current)}
          onChange={(event) => {
            const input = event.currentTarget;
            const inputType = (event.nativeEvent as InputEvent).inputType;
            const edited = editTypedDate(input.value, input.selectionStart ?? input.value.length, inputType, displayDate(current));
            caretRef.current = edited.caret;
            change(edited.value);
          }}
          className={
            'peer h-14 w-full rounded-xs border border-outline bg-transparent pr-14 pl-4 text-body-large text-on-surface tabular-nums placeholder:text-on-surface-variant ' +
            'focus:border-2 focus:border-primary focus:outline-none data-changed:border-2 data-changed:border-primary aria-invalid:border-error aria-invalid:focus:border-error'
          }
        />
        <label
          htmlFor={id}
          className="pointer-events-none absolute inset-x-3 -top-2 z-10 flex text-body-small text-on-surface-variant peer-focus:text-primary peer-aria-invalid:text-error"
        >
          <span className="pointer-events-auto min-w-0 truncate bg-(--field-background) px-1">
            {label}
            <RequiredMark required={required} />
          </span>
        </label>
        <div className="absolute top-1 right-1 z-20">
          <IconButton
            ref={pinButton}
            aria-label={UI_TEXTS.date.open(label)}
            aria-haspopup="dialog"
            aria-expanded={modal ? dialog : dockedOpen}
            onClick={openPanel}
          >
            <Icon name="calendar" />
          </IconButton>
        </div>
        {!modal && dockedOpen && (
          // Selector acoplado de M3 (md.comp.date-picker.docked): contenedor `surface-container-high`,
          // forma `corner-large` (16 dp, `rounded-lg`) y elevación `level3`; el modal usa `ModalDialog`.
          <div
            ref={placeDocked}
            id={panelId}
            role="dialog"
            aria-label={UI_TEXTS.date.picker(label)}
            className="absolute top-full left-0 z-30 mt-1 w-90 menu-max-width rounded-lg bg-surface-container-high px-3 pb-3 shadow-level-3"
          >
            <Calendar
              docked
              label={label}
              min={min}
              selected={selected}
              initial={today()}
              onChoose={(date) => {
                change(toIsoDate(date));
                close();
              }}
            />
          </div>
        )}
      </div>
      {hasError && <FieldError id={supportingTextId} message={shownError} />}
      {help !== undefined && (
        <p id={hasError ? undefined : supportingTextId} className="px-4 text-body-small text-on-surface-variant">
          {help}
        </p>
      )}
      {modal && (
        <ModalDialog
          title={UI_TEXTS.date.dialogTitle(label)}
          open={dialog}
          onClose={() => setDialog(false)}
          actions={
            <>
              <Button onClick={() => setDialog(false)}>{UI_TEXTS.cancel}</Button>
              <Button
                onClick={() => {
                  if (tentative !== null) change(toIsoDate(tentative));
                  setDialog(false);
                }}
              >
                {UI_TEXTS.accept}
              </Button>
            </>
          }
        >
          {dialog && <Calendar label={label} min={min} selected={tentative} initial={today()} onChoose={setTentative} />}
          <p className="mt-2 text-body-small text-on-surface-variant" aria-live="polite">
            {tentative === null ? UI_TEXTS.date.noneChosen : UI_TEXTS.date.chosen(displayDate(toIsoDate(tentative)))}
          </p>
        </ModalDialog>
      )}
    </div>
  );
}
