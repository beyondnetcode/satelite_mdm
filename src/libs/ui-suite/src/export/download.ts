import { EXPORT_MIME_TYPE, type ExportFormat } from './table-export.ts';

/**
 * Entrega un archivo generado en el navegador o descargado del servidor: un `Blob` con su tipo, un enlace `download` temporal y la URL
 * revocada después. Nada sale del navegador ni pasa por un servidor.
 */
export function downloadFile(content: Blob | Uint8Array | string, fileName: string, mimeType: string): void {
  // Un `Blob` (un archivo que devolvió el servidor, como la plantilla de una importación) se entrega tal cual.
  const blob = content instanceof Blob ? content : new Blob([content as BlobPart], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  // La descarga ya tomó la URL; se libera en la siguiente vuelta para no cortarla en navegadores lentos.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** `bandeja-expedientes-20261021-1430.xlsx`: base, fecha y hora del navegador y la extensión del formato. */
export function exportFileName(base: string, format: ExportFormat, now: Date = new Date()): string {
  const part = (value: number): string => String(value).padStart(2, '0');
  return `${base}-${String(now.getFullYear())}${part(now.getMonth() + 1)}${part(now.getDate())}-${part(now.getHours())}${part(now.getMinutes())}.${format}`;
}

/** El tipo de contenido de cada formato, para `downloadFile`. */
export const mimeTypeOf = (format: ExportFormat): string => EXPORT_MIME_TYPE[format];
