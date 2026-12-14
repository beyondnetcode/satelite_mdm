/**
 * Descarga un texto como archivo `.csv` (UTF-8) sin pasar por el servidor: el contenido ya está en el navegador. La
 * dirección del objeto se libera al terminar para no retener la memoria.
 */
export function downloadTextFile(fileName: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
