import { readZip, zipStore } from '@suite/zip';

/*
 * Lector y escritor MÍNIMOS de libros `.xlsx` para el simulador (API-MDM-005 §3.9). Solo con la plataforma —el ZIP de
 * `@suite/zip` (deflate con `DecompressionStream`) y `DOMParser` para el XML—, sin dependencias npm (S-07,
 * P-FE-10): el frontend no tiene librería de Excel autorizada y en la API el libro lo lee ClosedXML. No es un lector
 * general: lee las hojas con sus celdas como texto (compartido, en línea o fórmula) o número, que es lo que necesita la
 * importación de las clases IMO, y escribe un libro sin comprimir con estilo de texto y listas de validación.
 */

const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';

/** Una celda leída: su texto y si Excel la guardó como número (o fecha, que es un número con formato). */
export interface XlsxCell {
  readonly text: string;
  readonly numeric: boolean;
}

export interface XlsxSheet {
  readonly name: string;
  /** Filas por su número (1 = primera); cada una, sus celdas por columna (0 = A). Las filas vacías no están. */
  readonly rows: ReadonlyMap<number, ReadonlyArray<XlsxCell | undefined>>;
}

/** Bytes de un archivo con `FileReader`: también funciona donde `Blob.arrayBuffer` no existe (jsdom). */
export function readBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(reader.result instanceof ArrayBuffer ? new Uint8Array(reader.result) : new Uint8Array());
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('No se pudo leer el archivo'));
    };
    reader.readAsArrayBuffer(blob);
  });
}

/** SHA-256 en hexadecimal (Web Crypto). */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// --- Lectura del libro ---

function parseXml(bytes: Uint8Array): Document | null {
  const document = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml');
  return document.getElementsByTagName('parsererror').length > 0 ? null : document;
}

type Files = ReadonlyMap<string, Uint8Array>;

function xmlOf(files: Files, name: string): Document | null {
  const data = files.get(name);
  return data === undefined ? null : parseXml(data);
}

/** `B12` → columna 1 (0 = A). */
function columnOf(reference: string): number {
  let column = 0;
  for (const letter of reference.replace(/\d+$/, '')) column = column * 26 + (letter.charCodeAt(0) - 64);
  return column - 1;
}

function textOf(element: Element): string {
  return Array.from(element.getElementsByTagNameNS(MAIN_NS, 't'), (node) => node.textContent).join('');
}

function cellOf(cell: Element, shared: readonly string[]): XlsxCell {
  const type = cell.getAttribute('t');
  if (type === 'inlineStr') return { text: textOf(cell), numeric: false };
  const value = cell.getElementsByTagNameNS(MAIN_NS, 'v')[0]?.textContent ?? '';
  if (type === 's') return { text: shared[Number(value)] ?? '', numeric: false };
  return { text: value, numeric: type === null || type === 'n' };
}

function rowsOf(sheet: Document, shared: readonly string[]): ReadonlyMap<number, ReadonlyArray<XlsxCell | undefined>> {
  const rows = new Map<number, Array<XlsxCell | undefined>>();
  for (const row of Array.from(sheet.getElementsByTagNameNS(MAIN_NS, 'row'))) {
    const cells: Array<XlsxCell | undefined> = [];
    for (const cell of Array.from(row.getElementsByTagNameNS(MAIN_NS, 'c'))) cells[columnOf(cell.getAttribute('r') ?? 'A1')] = cellOf(cell, shared);
    if (cells.some((cell) => cell !== undefined && cell.text.trim() !== '')) rows.set(Number(row.getAttribute('r')), cells);
  }
  return rows;
}

/** Ruta de cada hoja del libro, por nombre y en su orden. */
function sheetPaths(files: Files): ReadonlyArray<readonly [string, string]> | null {
  const workbook = xmlOf(files, 'xl/workbook.xml');
  const relations = xmlOf(files, 'xl/_rels/workbook.xml.rels');
  if (workbook === null || relations === null) return null;
  const targets = new Map(Array.from(relations.getElementsByTagName('Relationship'), (relation) => [relation.getAttribute('Id'), relation.getAttribute('Target') ?? '']));
  return Array.from(workbook.getElementsByTagNameNS(MAIN_NS, 'sheet'), (sheet) => {
    const target = targets.get(sheet.getAttributeNS(REL_NS, 'id')) ?? '';
    return [sheet.getAttribute('name') ?? '', target.startsWith('/') ? target.slice(1) : `xl/${target}`] as const;
  });
}

/** Hojas del libro con sus celdas, o `null` si no es un `.xlsx` legible. */
export async function readXlsx(bytes: Uint8Array): Promise<readonly XlsxSheet[] | null> {
  const files = await readZip(bytes);
  const paths = files === null ? null : sheetPaths(files);
  if (files === null || paths === null) return null;
  const strings = xmlOf(files, 'xl/sharedStrings.xml');
  const shared = strings === null ? [] : Array.from(strings.getElementsByTagNameNS(MAIN_NS, 'si'), textOf);
  const sheets: XlsxSheet[] = [];
  for (const [name, path] of paths) {
    const sheet = xmlOf(files, path);
    if (sheet !== null) sheets.push({ name, rows: rowsOf(sheet, shared) });
  }
  return sheets;
}

// --- Escritura de la plantilla ---

function escape(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function letter(column: number): string {
  return String.fromCharCode(65 + column);
}

export interface XlsxTemplate {
  readonly sheet: string;
  readonly rows: ReadonlyArray<readonly string[]>;
  /** Listas de validación por columna (0 = A), de la fila 2 hasta `maxRows + 1`. */
  readonly lists: ReadonlyArray<{ readonly column: number; readonly values: readonly string[] }>;
  readonly maxRows: number;
}

function sheetXml(template: XlsxTemplate): string {
  const width = template.rows[0]?.length ?? 1;
  const rows = template.rows
    .map((row, index) => `<row r="${index + 1}">${row.map((value, column) => `<c r="${letter(column)}${index + 1}" s="1" t="inlineStr"><is><t xml:space="preserve">${escape(value)}</t></is></c>`).join('')}</row>`)
    .join('');
  const lists = template.lists
    .map(({ column, values }) => `<dataValidation type="list" allowBlank="1" sqref="${letter(column)}2:${letter(column)}${template.maxRows + 1}"><formula1>"${escape(values.join(','))}"</formula1></dataValidation>`)
    .join('');
  // Todas las columnas con el estilo 1 (formato «@», texto): Excel no convierte `1.1` en una fecha al escribir.
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="${MAIN_NS}"><cols><col min="1" max="${width}" width="18" style="1" customWidth="1"/></cols><sheetData>${rows}</sheetData><dataValidations count="${template.lists.length}">${lists}</dataValidations></worksheet>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="${MAIN_NS}"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`;

/** Partes del paquete del libro (nombre y XML); `writeXlsx` las empaqueta. */
export function xlsxParts(template: XlsxTemplate): ReadonlyArray<readonly [string, string]> {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return [
    [
      '[Content_Types].xml',
      `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    ],
    ['_rels/.rels', `${head}<Relationships xmlns="${PACKAGE_REL_NS}"><Relationship Id="rId1" Type="${REL_NS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${head}<workbook xmlns="${MAIN_NS}" xmlns:r="${REL_NS}"><sheets><sheet name="${escape(template.sheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    [
      'xl/_rels/workbook.xml.rels',
      `${head}<Relationships xmlns="${PACKAGE_REL_NS}"><Relationship Id="rId1" Type="${REL_NS}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL_NS}/styles" Target="styles.xml"/></Relationships>`,
    ],
    ['xl/styles.xml', STYLES],
    ['xl/worksheets/sheet1.xml', sheetXml(template)],
  ];
}

/** Libro de una hoja, sin comprimir, con todas las celdas como texto. */
export function writeXlsx(template: XlsxTemplate): Uint8Array {
  return zipStore(xlsxParts(template).map(([path, content]) => ({ path, content })));
}
