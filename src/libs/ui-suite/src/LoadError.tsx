import { Button } from './Button.tsx';
import { InlineNotice } from './InlineNotice.tsx';
import { UI_TEXTS } from './ui-texts.ts';

interface Props {
  /** Qué no se pudo cargar: «las solicitudes», «la solicitud». */
  readonly subject: string;
  readonly error: unknown;
  readonly onRetry: () => void;
}

/**
 * Código de correlación de un error de lectura, si lo trae: los errores de los gateways de la suite y de
 * SIL lo exponen en `correlation`. Se lee por su forma, sin conocer las clases: esta librería no depende
 * de ningún contrato (D-026).
 */
export function correlationOf(error: unknown): string | null {
  if (!(error instanceof Error) || !('correlation' in error)) return null;
  return typeof error.correlation === 'string' ? error.correlation : null;
}

/**
 * Error de lectura en la región afectada, no en toda la página. Falla cerrado: mensaje genérico
 * y, si existe, el código de correlación para soporte; nunca el detalle técnico (P-SEC-04).
 */
export function LoadError({ subject, error, onRetry }: Props) {
  const correlation = correlationOf(error);
  return (
    <InlineNotice
      severity="error"
      announce
      title={UI_TEXTS.loadError(subject)}
      actions={
        <Button variant="text-inherit" onClick={onRetry}>
          {UI_TEXTS.retry}
        </Button>
      }
    >
      {correlation !== null && UI_TEXTS.loadErrorSupport(correlation)}
    </InlineNotice>
  );
}
