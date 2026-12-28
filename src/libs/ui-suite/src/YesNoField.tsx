import { useId } from 'react';
import { Icon } from './Icon.tsx';
import { RequiredMark } from './Fields.tsx';
import { joinClasses } from './join-classes.ts';
import { UI_TEXTS } from './ui-texts.ts';
import { RadioControl } from './selection-control.tsx';

interface YesNoFieldProps {
  /** La pregunta completa: es la leyenda del grupo. */
  readonly label: string;
  readonly name: string;
  /** `SI`, `NO` o vacío: sin valor por defecto, nada viene marcado. */
  readonly defaultValue?: string;
  readonly required?: boolean;
  readonly error?: string | undefined;
  readonly help?: string | undefined;
  /** Id del primer botón de opción: el resumen de errores lleva el foco aquí. */
  readonly fieldId?: string;
  readonly className?: string;
  /**
   * Avisa de la respuesta elegida. El campo sigue sin controlar —el formulario lo lee al enviar—: quien sigue la
   * respuesta la devuelve en `defaultValue`, y así el reinicio del formulario tras la acción no la pierde.
   */
  readonly onValueChange?: (value: string) => void;
  /**
   * Cuando la respuesta muestra u oculta otro bloque (US-SIL-042: el grupo Transporte), el `fieldset` pasa a
   * `radiogroup` para exponer `aria-expanded` y `aria-controls`, que un grupo de botones de opción no admite en
   * cada botón. Sin ellos, es un grupo nativo como siempre.
   */
  readonly role?: 'radiogroup';
  readonly 'aria-expanded'?: boolean;
  readonly 'aria-controls'?: string;
}

const OPTIONS = [
  { value: 'SI', text: () => UI_TEXTS.yes },
  { value: 'NO', text: () => UI_TEXTS.no },
] as const;

/**
 * Pregunta de respuesta Sí o No (US-SIL-001: «¿El cliente requiere servicio de transporte?»). Dos botones de
 * opción nativos con la anatomía de M3 (`RadioControl`, G-365) en un `fieldset` con leyenda, con la anatomía del grupo «Tema»: flechas para moverse,
 * `Espacio` elige. No hay valor por defecto: hasta que la persona responde, ninguno está marcado.
 */
export function YesNoField({ label, name, defaultValue = '', required = false, error, help, fieldId, className, onValueChange, ...disclosure }: YesNoFieldProps) {
  const autoId = useId();
  const id = fieldId ?? autoId;
  const supportingTextId = `${id}-apoyo`;
  const hasError = error !== undefined && error !== '';
  return (
    <fieldset
      {...disclosure}
      aria-describedby={hasError || help !== undefined ? supportingTextId : undefined}
      className={joinClasses('flex min-w-0 flex-col gap-1', className)}
    >
      <legend className={joinClasses('mb-1 px-1 text-body-small', hasError ? 'text-error' : 'text-on-surface-variant')}>
        {label}
        <RequiredMark required={required} />
      </legend>
      <div className={joinClasses('flex flex-wrap gap-2 rounded-xs border p-1', hasError ? 'border-error' : 'border-outline')}>
        {OPTIONS.map((option, index) => (
          <label
            key={option.value}
            className="state-layer flex min-h-12 min-w-24 flex-1 cursor-pointer items-center gap-3 rounded-sm px-3 text-body-large text-on-surface has-checked:bg-secondary-container has-checked:text-on-secondary-container"
          >
            <RadioControl
              halo={false}
              invalid={hasError}
              id={index === 0 ? id : undefined}
              name={name}
              value={option.value}
              defaultChecked={defaultValue === option.value}
              required={required}
              onChange={onValueChange === undefined ? undefined : (event) => onValueChange(event.target.value)}
            />
            {option.text()}
          </label>
        ))}
      </div>
      {hasError ? (
        <p id={supportingTextId} className="flex items-start gap-1 px-4 text-body-small text-error">
          <Icon name="error" className="size-4" />
          <span>{error}</span>
        </p>
      ) : (
        help !== undefined && (
          <p id={supportingTextId} className="px-4 text-body-small text-on-surface-variant">
            {help}
          </p>
        )
      )}
    </fieldset>
  );
}
