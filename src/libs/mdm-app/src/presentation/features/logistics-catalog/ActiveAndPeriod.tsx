import { problemFrom, type LogisticsCatalogItem } from '@mdm/contracts';
import { DateField, InlineNotice, Switch } from '@suite/ui';
import { useState, type ReactNode } from 'react';
import { activeSwitchMode, statusChange, type ActiveSwitchMode } from '../../../domain/logistics-catalog.ts';
import { ACTIVE_SWITCH_TEXTS as A, CATALOG_FORM_TEXTS as F, TOGGLE_TEXTS } from './catalog-texts.ts';

/**
 * Interruptor «Activo» del formulario de alta y edición (D-1062, M3 `role="switch"`): el estado viaja en el mismo cuerpo
 * que los datos y el servidor aplica todo junto o nada. Con un sembrado pendiente de validar, encenderlo es su
 * validación; sin `logistics.approve` queda deshabilitado y la pista dice por qué. `notice` es una explicación de
 * contexto (p. ej. «activa antes el régimen») y `error`, el rechazo de una regla del estado, con el diálogo abierto.
 */
export function ActiveSwitchField({ status, pending, notice }: { readonly status: ActiveSwitchState; readonly pending: boolean; readonly notice?: ReactNode }) {
  const { active, mode } = status;
  const description = mode === 'locked' ? A.locked : mode === 'validates' && !active ? A.validates : A.help;
  return (
    <div className="flex flex-col gap-1">
      <Switch label={A.label} description={description} active={active} disabled={mode === 'locked' || pending} onChange={status.setActive} />
      {status.error !== null && (
        <InlineNotice severity="error" announce title={status.error} />
      )}
      {status.error === null && notice}
    </div>
  );
}

/**
 * Si el cuerpo pedía cambiar el estado y el servidor lo rechazó por una de sus reglas (D-1062) —`403` al validar un
 * sembrado sin permiso o los `409` que traduce `explain`—, lo pone bajo el interruptor y devuelve `true`: no se guardó
 * nada y el diálogo sigue abierto.
 */
export function rejectStatus(status: ActiveSwitchState, error: unknown, explain: (error: unknown) => string | null): boolean {
  if (status.requested.active === undefined) return false;
  const text = problemFrom(error)?.status === 403 ? TOGGLE_TEXTS.failedForbidden : explain(error);
  if (text === null) return false;
  status.setError(text);
  return true;
}

interface SavedOptions {
  readonly requested: { readonly active?: boolean };
  readonly code: string;
  readonly creating: boolean;
  /** En el alta sin «Activo»: el aviso con «Activar ahora» (RC-11). */
  readonly onCreated: (code: string) => void;
  readonly show: (text: string) => void;
  readonly afterWrite: () => Promise<void>;
}

/** Tras el guardado (una sola escritura): refresca y da un único aviso, que dice si además se activó o desactivó. */
export async function announceSaved(options: SavedOptions): Promise<void> {
  await options.afterWrite();
  if (options.requested.active !== undefined) options.show(options.requested.active ? A.savedAndActivated(options.code) : A.savedAndDeactivated(options.code));
  else if (options.creating) options.onCreated(options.code);
  else options.show(F.saved);
}

interface PeriodProps {
  readonly ids: { readonly from: string; readonly to: string };
  readonly value: { readonly from: string; readonly to: string };
  readonly errors: { readonly from?: string | undefined; readonly to?: string | undefined };
  readonly onFrom: (value: string) => void;
  readonly onTo: (value: string) => void;
}

/**
 * «Periodo (opcional)» (D-1062): un interruptor «Definir periodo de vigencia» muestra las fechas. Apagado, el registro rige
 * siempre (las dos fechas vacías); encendido, «Vigente desde» vacía es vigente desde siempre y «Vigente hasta» vacía, no caduca.
 * Abre encendido si el registro ya tiene alguna fecha; apagarlo las vacía.
 */
export function PeriodFields({ ids, value, errors, onFrom, onTo }: PeriodProps) {
  const [withPeriod, setWithPeriod] = useState(value.from !== '' || value.to !== '');
  const toggle = (on: boolean) => {
    setWithPeriod(on);
    if (!on) {
      onFrom('');
      onTo('');
    }
  };
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-2 text-title-small text-on-surface-variant">{F.period}</legend>
      <Switch label={F.periodToggle} description={F.periodToggleHelp} active={withPeriod} onChange={toggle} />
      {withPeriod && (
        <>
          <DateField fieldId={ids.from} label={F.periodFrom} help={F.periodFromHelp} value={value.from} error={errors.from} onValueChange={onFrom} />
          <DateField fieldId={ids.to} label={F.periodTo} help={F.periodToHelp} value={value.to} error={errors.to} onValueChange={onTo} />
        </>
      )}
    </fieldset>
  );
}

export interface ActiveSwitchState {
  readonly active: boolean;
  readonly setActive: (active: boolean) => void;
  readonly mode: ActiveSwitchMode;
  /** Sucio si lo está el resto del formulario o si el interruptor se movió respecto a lo abierto. */
  readonly dirtyWith: (formDirty: boolean) => boolean;
  /**
   * El campo `active` del mismo cuerpo (D-1062, atómico): solo si el estado pedido difiere del leído, para no pedir una
   * validación que nadie pidió. El servidor aplica datos y estado juntos, o nada.
   */
  readonly requested: { readonly active?: boolean };
  /** Qué hacer con el rechazo de una regla del estado; `null` si es otro. */
  readonly error: string | null;
  readonly setError: (error: string | null) => void;
  /** «Recargar y revisar» adopta el estado leído; «Descartar mis cambios» también lo pone en el interruptor. */
  readonly adopt: (fresh: LogisticsCatalogItem, keepDraft: boolean) => void;
}

/** Estado del interruptor «Activo» de un formulario de alta o edición (D-1062). */
export function useActiveSwitch(item: LogisticsCatalogItem | null, canValidate: boolean): ActiveSwitchState {
  const opened = item?.status === 'Active';
  const [isActive, setIsActive] = useState(opened);
  const [active, setActive] = useState(opened);
  const [error, setError] = useState<string | null>(null);
  return {
    active,
    setActive: (next) => {
      setActive(next);
      setError(null);
    },
    mode: activeSwitchMode(item, canValidate),
    dirtyWith: (formDirty) => formDirty || active !== opened,
    requested: statusChange(isActive, active) === null ? {} : { active },
    error,
    setError,
    adopt: (fresh, keepDraft) => {
      setIsActive(fresh.status === 'Active');
      if (!keepDraft) setActive(fresh.status === 'Active');
    },
  };
}
