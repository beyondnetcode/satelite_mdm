import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '../Button.tsx';
import { Icon } from '../Icon.tsx';
import { ModalDialog } from '../ModalDialog.tsx';
import { ErrorNavigationContext } from './ErrorSummary.tsx';

/** Lo que dura la salida del diálogo (`enter-animation`, 200 ms), con un margen: el contenido sigue montado hasta que termina. */
const EXIT_MS = 250;

interface Props {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  /** Cuántos campos hay por corregir: va en la cabecera. */
  readonly count: number;
  /** Lo que muestra: el `ErrorSummary` y lo que lo acompañe. Solo se monta mientras el diálogo está abierto y mientras se desvanece al cerrarse. */
  readonly children: ReactNode;
}

/**
 * Diálogo básico de M3 con los problemas de un formulario al guardar (WCAG 3.3.1), pensado para que no pase desapercibido:
 * una cabecera sobria con un icono de error, y los
 * campos agrupados por sección, cada uno una fila entera. Pulsar una fila cierra el diálogo y lleva el foco al campo
 * —abriendo antes su sección, si está oculta—; «Cerrar» devuelve el foco a donde estaba.
 */
export function ErrorDialog({ open, onClose, title, count, children }: Props) {
  // Al cerrar, el contenido espera a que termine la salida: si se desmontara de golpe, el diálogo se encogería a la cabecera mientras se desvanece.
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    if (open) return undefined;
    const timer = setTimeout(() => setMounted(false), EXIT_MS);
    return () => clearTimeout(timer);
  }, [open]);
  const header = (
    <header className="flex items-center gap-4 pb-2">
      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-container-highest text-error">
        <Icon name="error" className="size-6" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-headline-small">{title}</h2>
        <p className="text-body-medium text-on-surface-variant">
          {count} {count === 1 ? 'campo' : 'campos'} por corregir. Pulsa uno para ir a él.
        </p>
      </div>
    </header>
  );
  return (
    <ModalDialog open={open} onClose={onClose} title={title} header={header}>
      <ErrorNavigationContext.Provider value={onClose}>
        {mounted && (
          <>
            {/* Al abrirse, el foco va al contenido (los lectores de pantalla leen el aviso) y desde ahí se recorren los enlaces. */}
            <div tabIndex={-1} data-autofocus="" className="-mx-6 max-h-112 overflow-y-auto outline-none">
              {children}
            </div>
            <div className="flex justify-end pt-4">
              <Button variant="filled" onClick={onClose}>
                Cerrar
              </Button>
            </div>
          </>
        )}
      </ErrorNavigationContext.Provider>
    </ModalDialog>
  );
}
