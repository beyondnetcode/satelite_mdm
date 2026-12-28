import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, IconButton } from './Button.tsx';
import { Icon } from './Icon.tsx';
import { UI_TEXTS } from './ui-texts.ts';

interface Message {
  readonly text: string;
  readonly action?: { readonly label: string; readonly onPress: () => void };
}

interface SnackbarContext {
  readonly show: (message: Message) => void;
}

const Context = createContext<SnackbarContext | null>(null);

const DURATION_MS = 6000;

/**
 * Snackbar de M3 para lo transitorio (resultado de guardar, copiado). Una sola acción de texto y el cierre como
 * botón de icono de 48 dp (nunca dos botones de texto, UI-15); de 344 a 560 dp de ancho. Si lleva acción no se
 * cierra sola. La región en vivo existe siempre, vacía, para que el lector anuncie el cambio
 * (WCAG 4.1.3).
 */
export function SnackbarProvider({ children }: { readonly children: ReactNode }) {
  const [message, setMessage] = useState<Message | null>(null);
  // Con el puntero encima o el foco dentro el temporizador se detiene y, al salir, sigue con el tiempo que
  // quedaba (WCAG 2.2.1): quien lee despacio o usa el teclado no pierde el mensaje.
  const [paused, setPaused] = useState(false);
  const clock = useRef<{ readonly message: Message | null; readonly remaining: number }>({ message: null, remaining: DURATION_MS });
  const dismiss = useCallback(() => {
    setMessage(null);
    setPaused(false);
  }, []);
  const show = useCallback((created: Message) => {
    setPaused(false);
    setMessage(created);
  }, []);
  const value = useMemo(() => ({ show: show }), [show]);

  useEffect(() => {
    if (message === null || message.action !== undefined || paused) return;
    if (clock.current.message !== message) clock.current = { message, remaining: DURATION_MS };
    const startedAt = Date.now();
    const timer = setTimeout(dismiss, clock.current.remaining);
    return () => {
      clearTimeout(timer);
      clock.current = { message, remaining: Math.max(0, clock.current.remaining - (Date.now() - startedAt)) };
    };
  }, [message, paused, dismiss]);

  return (
    <Context value={value}>
      {children}
      <div role="status" aria-live="polite" aria-atomic="true" className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center p-4 pb-24 expanded:pb-4">
        {message !== null && (
          <div
            role="presentation"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
            }}
            className="pointer-events-auto flex min-h-12 w-full max-w-140 medium:min-w-86 items-center gap-2 rounded-xs bg-inverse-surface py-1 pr-1 pl-4 text-body-medium text-inverse-on-surface shadow-level-3"
          >
            <span className="min-w-0 flex-1">{message.text}</span>
            {message.action !== undefined && (
              <Button
                variant="text-inverse"
                onClick={() => {
                  message.action?.onPress();
                  dismiss();
                }}
              >
                {message.action.label}
              </Button>
            )}
            <IconButton aria-label={UI_TEXTS.close} inverse onClick={dismiss}>
              <Icon name="close" />
            </IconButton>
          </div>
        )}
      </div>
    </Context>
  );
}

export function useSnackbar(): SnackbarContext {
  const context = use(Context);
  if (context === null) throw new Error('useSnackbar requiere un SnackbarProvider');
  return context;
}
