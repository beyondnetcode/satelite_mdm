/**
 * Ref de un panel desplegable (calendario, lista de opciones): al montarse, desplaza lo justo sus contenedores —el
 * cuerpo de un diálogo, la página— para que se vea entero, en vez de quedar cortado en el borde. Sin
 * `scrollIntoView` (jsdom) no hace nada.
 */
export function revealWhenShown(element: HTMLElement | null): void {
  if (element !== null && typeof element.scrollIntoView === 'function') element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** Una palabra con guion entre letras o cifras: `SIL-00011`, `SIL-00011-01`, `cut-off`. */
const HYPHENATED = /(\S*\w-\w\S*)/u;

/**
 * Un título que no parte sus palabras con guion al final de la línea: «SIL-» arriba y «00011» abajo hacía ilegible el
 * ID. El texto y el nombre accesible no cambian; cada palabra con guion solo va en un `nowrap`.
 */
export function KeepHyphenated({ text }: { readonly text: string }) {
  return (
    <>
      {text.split(HYPHENATED).map((part, index) =>
        // `split` con un grupo deja las palabras con guion en las posiciones impares.
        index % 2 === 1 ? (
          // Las partes de un texto fijo no se reordenan: la posición sirve de clave.
          <span key={index} className="whitespace-nowrap">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}
