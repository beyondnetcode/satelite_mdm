import { Button, GuardedButton } from '@suite/ui';
import { useId, type ReactNode } from 'react';

/** Acción primaria de la sección: disponible, o deshabilitada con su explicación visible. */
export type SectionAction =
  | { readonly kind: 'available'; readonly label: string; readonly onSelect: (trigger: HTMLElement) => void }
  | {
      readonly kind: 'blocked';
      readonly label: string;
      readonly reason: string;
      /**
       * Qué hacer, si el bloqueo lo explica el acceso simulado del prototipo de niveles de acceso (depende del rol que el token trae
       * para la sede): con ella, el motivo y la salida van en el tooltip (`GuardedButton`), como «Nueva organización». Sin ella, el
       * motivo es el texto de apoyo visible de siempre.
       */
      readonly exit?: string | null;
    };

interface Props {
  /** Interruptor o pestañas de filtro, a la izquierda. */
  readonly filter?: ReactNode;
  /** `null` si la persona no puede (o la organización es de solo lectura): no se pinta (UX-MDM-001 §5.4). */
  readonly action: SectionAction | null;
}

/** El botón bloqueado: con salida, `GuardedButton` (tooltip con el motivo y la salida); sin ella, el motivo como texto de apoyo visible. */
function BlockedAction({ action }: { readonly action: Extract<SectionAction, { readonly kind: 'blocked' }> }) {
  const reasonId = useId();
  if (action.exit !== undefined) {
    return (
      <GuardedButton variant="tonal" blocked={{ reason: action.reason, exit: action.exit }} exitPlacement="tooltip">
        {action.label}
      </GuardedButton>
    );
  }
  return (
    <>
      <Button variant="tonal" aria-disabled aria-describedby={reasonId}>
        {action.label}
      </Button>
      <p id={reasonId} className="text-body-small text-on-surface-variant">
        {action.reason}
      </p>
    </>
  );
}

/**
 * Barra de sección (UI-MDM-001 §3.3 y §5.2): filtro a la izquierda y botón tonal con la acción primaria a la derecha.
 * Bloqueada (organización suspendida), el botón conserva el foco con `aria-disabled` y su explicación es texto de
 * apoyo visible, enlazado con `aria-describedby` (WCAG 1.4.13; UX-MDM-001 §5.4), no un _tooltip_. La excepción es el bloqueo
 * por el rol de la sede del acceso simulado, que trae salida: entonces es la guarda común de la suite (`GuardedButton`).
 */
export function SectionToolbar({ filter, action }: Props) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      {filter !== undefined && <div className="min-w-64 flex-1">{filter}</div>}
      {action !== null && (
        <div className="ms-auto flex flex-col items-end gap-1">
          {action.kind === 'available' ? (
            <Button variant="tonal" onClick={(event) => action.onSelect(event.currentTarget)}>
              {action.label}
            </Button>
          ) : (
            <BlockedAction action={action} />
          )}
        </div>
      )}
    </div>
  );
}
