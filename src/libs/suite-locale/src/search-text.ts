/**
 * Regla única de la suite para comparar un texto buscado (sin React: la usan `@suite/ui`, los contratos y los simuladores, por
 * `@suite/locale`). Plegar un texto es:
 *
 * 1. descomponerlo (NFD) y quitar las marcas combinantes (`\p{M}`): «Perú» → «Peru», «ñ» → «n»;
 * 2. pasarlo a minúsculas con las reglas del español (`es`);
 * 3. recortar los espacios de los extremos y unir los de dentro en uno: «  Exportación   FCL » → «exportacion fcl».
 *
 * Dos textos se comparan siempre plegados los DOS. Se quitan solo las marcas combinantes, no los signos sueltos (`^`, `~`,
 * `·`): «Callao · DEPOT» conserva su punto medio. El servidor que filtre lo mismo debe aplicar esta regla.
 */
export function foldSearchText(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es').trim().replace(/\s+/g, ' ');
}

/** ¿Alguno de los valores contiene lo buscado, plegados ambos? Texto vacío (o solo espacios): todo coincide. */
export function matchesSearchText(text: string, ...values: ReadonlyArray<string | null | undefined>): boolean {
  const needle = foldSearchText(text);
  if (needle === '') return true;
  return values.some((value) => value !== null && value !== undefined && foldSearchText(value).includes(needle));
}

/** Tramo `[start, end)` del texto ORIGINAL. */
export interface TextRange {
  readonly start: number;
  readonly end: number;
}

/**
 * Dónde está lo buscado dentro de `text`, en posiciones del texto original (para marcarlo), con la misma regla que
 * `foldSearchText`: cada carácter plegado recuerda de qué tramo del original viene, así que las tildes quitadas y los
 * espacios unidos no desplazan la marca. `null` si no aparece o si lo buscado queda vacío.
 */
export function findSearchText(text: string, query: string): TextRange | null {
  const needle = foldSearchText(query);
  if (needle === '') return null;
  // Por cada unidad UTF-16 del texto plegado (no por carácter: `indexOf` cuenta en unidades), el tramo del original.
  let folded = '';
  const origin: TextRange[] = [];
  const append = (piece: string, from: TextRange): void => {
    folded += piece;
    origin.push(...Array.from({ length: piece.length }, () => from));
  };
  let offset = 0;
  for (const character of text) {
    const span = { start: offset, end: offset + character.length };
    offset = span.end;
    const previous = origin.at(-1);
    // Un espacio tras otro se une al anterior; los de los extremos no estorban: lo buscado empieza y acaba sin espacio.
    if (!/\s/u.test(character)) append(character.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es'), span);
    else if (folded.endsWith(' ') && previous !== undefined) origin[origin.length - 1] = { start: previous.start, end: span.end };
    else append(' ', span);
  }
  const at = folded.indexOf(needle);
  const from = origin[at];
  const to = origin[at + needle.length - 1];
  return at < 0 || from === undefined || to === undefined ? null : { start: from.start, end: to.end };
}
