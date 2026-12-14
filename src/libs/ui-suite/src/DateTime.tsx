import type { ComponentPropsWithoutRef } from 'react';
import { formatInstant, type InstantFormatOptions } from './format.ts';
import { joinClasses } from './join-classes.ts';

type DateTimeProps = Omit<ComponentPropsWithoutRef<'time'>, 'dateTime' | 'children'> &
  InstantFormatOptions & {
    /** Instante RFC 3339 (`createdAt`, `updatedAt`…). Solo viaja en el atributo `dateTime`: nunca se pinta crudo. */
    readonly instant: string;
  };

/**
 * Un instante en pantalla (D-1072): fecha y hora con segundos en la región y la zona del navegador, dentro de `<time>` con el
 * instante ISO en `dateTime` para tecnologías de apoyo y máquinas. Cifras tabulares y sin partir. En una columna de listado,
 * `precision="minutes"` (D-1084): el instante exacto sigue en `dateTime` y en la ficha.
 */
export function DateTime({ instant, locales, timeZone, precision, className, ...rest }: DateTimeProps) {
  const options: InstantFormatOptions = {
    ...(locales === undefined ? {} : { locales }),
    ...(timeZone === undefined ? {} : { timeZone }),
    ...(precision === undefined ? {} : { precision }),
  };
  return (
    <time {...rest} dateTime={instant} className={joinClasses('whitespace-nowrap tabular-nums', className)}>
      {formatInstant(instant, options)}
    </time>
  );
}
