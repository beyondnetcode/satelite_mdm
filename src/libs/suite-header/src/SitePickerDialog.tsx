import { Button, InlineNotice, ModalDialog } from '@suite/ui';
import { useState } from 'react';
import { sitePickerTexts } from './header-texts.ts';

/** Un perfil elegible: su id y su etiqueta ya compuesta («Jefatura · Callao · DEPOT»). */
export interface SiteOption {
  readonly profileId: string;
  readonly label: string;
}

interface Props {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  /** Sigla del sistema: «Elige tu perfil de SIL». */
  readonly systemCode: string;
  readonly options: readonly SiteOption[];
  /** Perfil vigente del sistema: llega preseleccionado. */
  readonly currentId: string;
  /** «Abrir SIL» desde la suite; «Cambiar» desde un sistema o desde «Tu sesión» (UX-SIL-001-A2 §3.3). */
  readonly actionLabel: string;
  /** Pide el cambio del perfil elegido. Quien llama decide si antes pregunta «¿Salir sin guardar?» (CA-16). */
  readonly onConfirm: (profileId: string) => void;
  /** El cambio está en curso: el envío no se repite (`aria-disabled` del botón). */
  readonly pending?: boolean;
  /**
   * El último cambio falló: el diálogo sigue abierto con «No se pudo cambiar el perfil. Sigues con el anterior.» y
   * «Reintentar», y el perfil vigente no cambia (CA-17).
   */
  readonly failed?: boolean;
}

/**
 * Cambio de perfil de un sistema (UX-SIL-001-A2 §3.3; S-03 de A1): un diálogo básico con botones de opción, uno por perfil
 * concedido en ese sistema. Mientras el gateway responde, el envío no se repite (`aria-disabled` del botón) y un fallo se
 * dice dentro del diálogo, con el perfil anterior intacto. El contenido solo existe abierto: cada
 * apertura empieza con el perfil vigente.
 */
export function SitePickerDialog({ isOpen, onClose, ...rest }: Props) {
  return (
    <ModalDialog open={isOpen} onClose={onClose} title={sitePickerTexts(rest.systemCode).title}>
      {isOpen && <Content onClose={onClose} {...rest} />}
    </ModalDialog>
  );
}

function Content({ onClose, systemCode, options, currentId, actionLabel, onConfirm, pending = false, failed = false }: Omit<Props, 'isOpen'>) {
  const [chosen, setChosen] = useState(currentId);
  const texts = sitePickerTexts(systemCode);
  const confirm = (): void => {
    if (!pending) onConfirm(chosen);
  };
  return (
    <form
      method="dialog"
      aria-busy={pending}
      onSubmit={(event) => {
        event.preventDefault();
        confirm();
      }}
      className="flex flex-col gap-4"
    >
      <p className="text-body-medium">{texts.supportText}</p>
      {failed && (
        <InlineNotice
          severity="error"
          announce
          actions={
            <Button variant="text-inherit" onClick={confirm}>
              {texts.retry}
            </Button>
          }
        >
          {texts.failed}
        </InlineNotice>
      )}
      <fieldset className="flex flex-col">
        <legend className="mb-1 text-title-small">{texts.legend}</legend>
        {options.map((option) => (
          <label key={option.profileId} className="state-layer flex min-h-12 cursor-pointer items-center gap-3 rounded-xs px-2 text-body-large">
            <input
              type="radio"
              name={`perfil-${systemCode.toLowerCase()}`}
              value={option.profileId}
              checked={chosen === option.profileId}
              onChange={() => setChosen(option.profileId)}
              className="size-5 shrink-0 accent-primary"
            />
            <span className="min-w-0 break-words">{option.label}</span>
          </label>
        ))}
      </fieldset>
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>{texts.cancel}</Button>
        <Button type="submit" pending={pending}>
          {actionLabel}
        </Button>
      </div>
    </form>
  );
}
