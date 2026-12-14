/*
 * Lectura de un ZIP con la plataforma: el directorio central a mano y las entradas comprimidas (método 8, deflate) con
 * `DecompressionStream('deflate-raw')`, sin dependencias (S-07, ADR-0109 P-FE-10). Lo justo para leer un libro .xlsx
 * que guardó Excel; sin ZIP64 ni cifrado. Un archivo que no se puede leer devuelve `null`: quien llama lo explica.
 */

/** ¿Empieza por la firma de una cabecera local de ZIP (`PK\x03\x04`)? Un `.xlsx` es un paquete ZIP. */
export function hasZipSignature(bytes: Uint8Array): boolean {
  return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

interface StoredEntry {
  readonly method: number;
  readonly size: number;
  readonly data: Uint8Array;
}

export interface ReadZipOptions {
  /**
   * Tope del contenido descomprimido de todo el archivo (por omisión, 16 MiB): una bomba ZIP declara poco y se infla
   * mucho, así que se comprueba lo declarado y lo que de verdad sale.
   */
  readonly maxBytes?: number;
}

const DEFAULT_MAX_BYTES = 16 * 1024 * 1024;
const END_OF_CENTRAL_DIRECTORY = 0x06_05_4b_50;
const CENTRAL_FILE_HEADER = 0x02_01_4b_50;
const LOCAL_FILE_HEADER = 0x04_03_4b_50;

function endOfCentralDirectory(view: DataView): number {
  let end = view.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== END_OF_CENTRAL_DIRECTORY) end -= 1;
  return end;
}

/** Una entrada del directorio central y sus datos tal como están guardados; `null` si la estructura no cuadra. */
function entryAt(bytes: Uint8Array, view: DataView, offset: number): { readonly name: string; readonly entry: StoredEntry; readonly next: number } | null {
  if (offset + 46 > bytes.length || view.getUint32(offset, true) !== CENTRAL_FILE_HEADER) return null;
  const nameLength = view.getUint16(offset + 28, true);
  const local = view.getUint32(offset + 42, true);
  if (local + 30 > bytes.length || view.getUint32(local, true) !== LOCAL_FILE_HEADER) return null;
  const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
  const end = start + view.getUint32(offset + 20, true);
  if (end > bytes.length) return null;
  return {
    name: new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength)),
    entry: { method: view.getUint16(offset + 10, true), size: view.getUint32(offset + 24, true), data: bytes.subarray(start, end) },
    next: offset + 46 + nameLength + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true),
  };
}

function directory(bytes: Uint8Array): ReadonlyMap<string, StoredEntry> | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = endOfCentralDirectory(view);
  if (end < 0) return null;
  const entries = new Map<string, StoredEntry>();
  let offset = view.getUint32(end + 16, true);
  for (let index = 0; index < view.getUint16(end + 10, true); index += 1) {
    const found = entryAt(bytes, view, offset);
    if (found === null) return null;
    entries.set(found.name, found.entry);
    offset = found.next;
  }
  return entries;
}

async function inflate(entry: StoredEntry): Promise<Uint8Array | null> {
  if (entry.method === 0) return entry.data;
  if (entry.method !== 8) return null;
  const body = new Response(new Uint8Array(entry.data)).body;
  if (body === null) return null;
  return new Uint8Array(await new Response(body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
}

/** Descomprime cada entrada sin pasar de `maxBytes` en total; `null` si alguna no se puede o se infla de más. */
async function inflateAll(entries: ReadonlyMap<string, StoredEntry>, maxBytes: number): Promise<ReadonlyMap<string, Uint8Array> | null> {
  const files = new Map<string, Uint8Array>();
  let total = 0;
  for (const [name, entry] of entries) {
    const data = await inflate(entry);
    if (data === null || data.length > entry.size) return null;
    total += data.length;
    if (total > maxBytes) return null;
    files.set(name, data);
  }
  return files;
}

const declaredSize = (entries: ReadonlyMap<string, StoredEntry>): number => [...entries.values()].reduce((sum, entry) => sum + entry.size, 0);

/**
 * Las entradas de un ZIP, por nombre y descomprimidas; `null` si no es un ZIP legible, usa un método distinto de 0 u
 * 8, o supera `maxBytes`. No comprueba el CRC: lo que importa es si el contenido se puede interpretar después.
 */
export async function readZip(bytes: Uint8Array, options: ReadZipOptions = {}): Promise<ReadonlyMap<string, Uint8Array> | null> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const entries = hasZipSignature(bytes) ? directory(bytes) : null;
  if (entries === null || declaredSize(entries) > maxBytes) return null;
  try {
    return await inflateAll(entries, maxBytes);
  } catch {
    // Un deflate roto o truncado: el archivo no se puede leer, y eso es lo que se informa.
    return null;
  }
}
