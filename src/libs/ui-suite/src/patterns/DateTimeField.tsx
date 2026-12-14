import { useState } from 'react';
import { DateField } from '../DateField.tsx';
import { InlineNotice } from '../InlineNotice.tsx';
import { TimeField } from '../TimeField.tsx';
import { displayDate } from '../dates.ts';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const isIsoDate = (value: string): boolean => ISO_DATE.test(value);

interface DateTimeFieldProps {
  /** Nombre del dato, para la leyenda del grupo: «Cut-off». */
  readonly title: string;
  readonly dateName: string;
  readonly timeName: string;
  readonly dateLabel: string;
  readonly timeLabel: string;
  /** Prefijo de los ids: el campo de fecha queda en `{prefijo}-{dateName}`, el de hora en `{prefijo}-{timeName}`. */
  readonly prefix: string;
  readonly date: string;
  readonly time: string;
  readonly dateError?: string | undefined;
  readonly timeError?: string | undefined;
  readonly help?: string | undefined;
  /**
   * Lo más temprano que se recomienda (p. ej. ahora, en Lima): una fecha anterior a `date` o, si la fecha elegida es ese
   * día, una hora anterior a `time` se avisan al momento, debajo de los campos. Es solo un aviso: el calendario deja
   * elegir cualquier día y nada impide guardar (PROTOTIPO, pedido del SM del 2026-11-11).
   *
   * Sin `time`, el mínimo es solo de fecha (modificar y reactivar: hoy menos siete días): la hora no se revisa
   * y la fecha con que empieza el campo —la ya guardada— no se avisa aunque sea anterior.
   */
  readonly min?: { readonly date: string; readonly time?: string } | undefined;
  /**
   * Lo más tarde que se recomienda (p. ej. el cut-off para el llenado): si la fecha y la hora elegidas, ya completas,
   * son posteriores, se avisa `maxMessage` al momento, debajo de los campos. Es solo un aviso: no marca error ni impide
   * guardar (PROTOTIPO, pedido del SM del 2026-11-11). Con `max` incompleto no se revisa nada.
   */
  readonly max?: { readonly date: string; readonly time: string } | undefined;
  readonly maxMessage?: string | undefined;
  /** Avisa de cada cambio de fecha u hora, para que otro campo (p. ej. el llenado) use este como tope. */
  readonly onChange?: ((value: { readonly date: string; readonly time: string }) => void) | undefined;
  /** Texto de apoyo de la hora; por defecto, la zona horaria de la operación. */
  readonly timeHelp?: string;
  /**
   * Si los campos llevan `name` (`dateName` y `timeName`) y viajan con el formulario; por defecto, sí. Con `false`
   * `dateName` y `timeName` solo forman los ids: el valor lo guarda quien monta el campo, con `onChange`.
   */
  readonly named?: boolean;
  /** Cuál de los dos campos recibe el foco al abrirse el `ModalDialog` que lo contiene (`data-autofocus`). */
  readonly dialogAutoFocus?: 'date' | 'time' | undefined;
}

type Min = DateTimeFieldProps['min'];

/**
 * Avisos que se muestran al momento: una fecha anterior al mínimo o, si la fecha es la del mínimo, una hora anterior a la
 * suya. Con un mínimo solo de fecha, la fecha con que empezó el campo no se avisa. No son errores: no impiden guardar.
 */
function pastNotice(min: Min, initialDate: string, chosenDate: string, chosenTime: string): string | undefined {
  if (min === undefined) return undefined;
  const dateOnly = min.time === undefined;
  const minTime = chosenDate === min.date ? min.time : undefined;
  if (isIsoDate(chosenDate) && chosenDate < min.date && !(dateOnly && chosenDate === initialDate)) {
    return dateOnly ? `Ten en cuenta que estás colocando una fecha anterior al ${displayDate(min.date)}.` : 'Ten en cuenta que estás colocando una fecha anterior a la fecha actual.';
  }
  if (minTime !== undefined && TIME.test(chosenTime) && chosenTime < minTime) {
    return `Ten en cuenta que estás colocando una hora menor a la hora actual (${minTime}, hora de Lima).`;
  }
  return undefined;
}

/** `true` si la fecha y la hora elegidas, ambas completas, son posteriores al tope. */
function afterMax(max: DateTimeFieldProps['max'], chosenDate: string, chosenTime: string): boolean {
  if (max === undefined || !isIsoDate(max.date) || !TIME.test(max.time)) return false;
  if (!isIsoDate(chosenDate) || !TIME.test(chosenTime)) return false;
  return `${chosenDate}T${chosenTime}` > `${max.date}T${max.time}`;
}

/**
 * Composición de M3 (D-021): fecha y hora de un mismo dato con el selector de fecha y el de hora lado a lado
 * (US-SIL-001: «Selector de fecha y hora»). Se informan las dos o ninguna; la hora es la de Lima (UTC-5).
 */
export function DateTimeField(props: DateTimeFieldProps) {
  const { title, dateName, timeName, dateLabel, timeLabel, prefix, date, time, dateError, timeError, help, min, max, maxMessage, onChange, timeHelp = 'Hora de Lima.' } = props;
  const named = props.named ?? true;
  const autofocus = (part: 'date' | 'time'): string | undefined => (props.dialogAutoFocus === part ? '' : undefined);
  // La fecha elegida decide si la hora tiene mínimo: solo cuando es el primer día admitido.
  const [chosenDate, setChosenDate] = useState(date);
  const [chosenTime, setChosenTime] = useState(time);
  // Los avisos salen al escribir y no impiden guardar: una fecha u hora pasadas y, si hay tope, una posterior a él.
  const notices = [pastNotice(min, date, chosenDate, chosenTime), afterMax(max, chosenDate, chosenTime) ? maxMessage : undefined].filter(
    (notice): notice is string => notice !== undefined,
  );
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="sr-only">{title}</legend>
      <div className="grid grid-date-time gap-2">
        <DateField
          fieldId={`${prefix}-${dateName}`}
          {...(named ? { name: dateName } : {})}
          data-autofocus={autofocus('date')}
          value={chosenDate}
          onValueChange={(next) => {
            setChosenDate(next);
            onChange?.({ date: next, time: chosenTime });
          }}
          label={dateLabel}
          error={dateError}
          help={help}
        />
        <TimeField
          fieldId={`${prefix}-${timeName}`}
          {...(named ? { name: timeName } : {})}
          data-autofocus={autofocus('time')}
          value={chosenTime}
          onValueChange={(next) => {
            setChosenTime(next);
            onChange?.({ date: chosenDate, time: next });
          }}
          label={timeLabel}
          error={timeError}
          help={timeHelp}
        />
      </div>
      {notices.map((notice) => (
        <InlineNotice key={notice} severity="warning" announce>
          {notice}
        </InlineNotice>
      ))}
    </fieldset>
  );
}
