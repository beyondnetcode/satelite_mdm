import { Icon, RadioControl, Tag, joinClasses, type IconName } from '@suite/ui';
import { useId } from 'react';

export interface CardOption<T extends string> {
  readonly value: T;
  readonly icon: IconName;
  readonly title: string;
  readonly text: string;
  /** Una condición de la opción (p. ej. «Planes superiores»). */
  readonly note?: string;
}

interface OptionCardsProps<T extends string> {
  readonly legend: string;
  /** La pregunta ya se lee encima: la leyenda queda solo para el lector de pantalla. */
  readonly hideLegend?: boolean;
  readonly options: ReadonlyArray<CardOption<T>>;
  readonly value: T;
  readonly onChange: (value: T) => void;
}

/** Una elección que se entiende sin abrirla: cada opción dice qué es y para qué sirve. Son botones de opción nativos. */
export function OptionCards<T extends string>({ legend, hideLegend = false, options, value, onChange }: OptionCardsProps<T>) {
  const name = useId();
  return (
    <fieldset>
      <legend className={hideLegend ? 'sr-only' : 'pb-3 text-title-medium'}>{legend}</legend>
      <div className="grid gap-3 medium:grid-cols-2">
        {options.map((option) => {
          const chosen = option.value === value;
          const id = `${name}-${option.value}`;
          return (
            <label
              key={option.value}
              htmlFor={id}
              className={joinClasses('focus-ring-has flex min-w-0 cursor-pointer items-start gap-3 rounded-md border p-4 transition-colors', chosen ? 'border-primary bg-surface-container-high' : 'border-outline-variant hover:border-outline')}
            >
              <Icon name={option.icon} className={chosen ? 'text-primary' : 'text-on-surface-variant'} />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2 text-title-medium">
                  {option.title}
                  {option.note !== undefined && (
                    <Tag size="compact" tone="outline">
                      {option.note}
                    </Tag>
                  )}
                </span>
                <span className="text-body-medium text-on-surface-variant">{option.text}</span>
              </span>
              <RadioControl id={id} name={name} halo={false} value={option.value} checked={chosen} onChange={() => onChange(option.value)} />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
