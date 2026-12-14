import { describe, expect, it } from 'vitest';
import { hasZipSignature, readZip } from './zip-read.ts';
import { crc32, zipStore } from './zip-store.ts';

const decode = (data: Uint8Array | undefined): string => new TextDecoder().decode(data);

async function deflate(text: string): Promise<Uint8Array> {
  const body = new Response(new TextEncoder().encode(text)).body;
  if (body === null) throw new Error('Sin cuerpo');
  return new Uint8Array(await new Response(body.pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
}

/** Un ZIP como lo guarda Excel: cada entrada con deflate (método 8). El CRC va a 0: `readZip` no lo comprueba. */
async function deflatedZip(files: ReadonlyArray<readonly [string, string]>): Promise<Uint8Array> {
  const le = (value: number, size: 2 | 4) => Array.from({ length: size }, (_, index) => (value >>> (8 * index)) & 0xff);
  const local: number[] = [];
  const central: number[] = [];
  for (const [name, content] of files) {
    const data = await deflate(content);
    const nameBytes = [...new TextEncoder().encode(name)];
    const size = new TextEncoder().encode(content).length;
    const common = [...le(20, 2), ...le(0, 2), ...le(8, 2), ...le(0, 4), ...le(0, 4), ...le(data.length, 4), ...le(size, 4), ...le(nameBytes.length, 2), ...le(0, 2)];
    central.push(...le(0x02014b50, 4), ...le(20, 2), ...common, ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(local.length, 4), ...nameBytes);
    local.push(...le(0x04034b50, 4), ...common, ...nameBytes, ...data);
  }
  const end = [...le(0x06054b50, 4), ...le(0, 4), ...le(files.length, 2), ...le(files.length, 2), ...le(central.length, 4), ...le(local.length, 4), ...le(0, 2)];
  return new Uint8Array([...local, ...central, ...end]);
}

describe('zipStore y crc32', () => {
  it('CRC-32 de referencia («123456789» → CBF43926)', () => {
    expect(crc32(new TextEncoder().encode('123456789')).toString(16)).toBe('cbf43926');
  });

  it('empaqueta los archivos en su orden, con su CRC, y se leen de vuelta', async () => {
    const zip = zipStore([
      { path: 'a.txt', content: 'hola' },
      { path: 'carpeta/ñ.xml', content: '<x/>' },
    ]);
    expect(hasZipSignature(zip)).toBe(true);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    expect(view.getUint32(14, true)).toBe(crc32(new TextEncoder().encode('hola')));
    const files = await readZip(zip);
    expect([...(files?.keys() ?? [])]).toEqual(['a.txt', 'carpeta/ñ.xml']);
    expect(decode(files?.get('carpeta/ñ.xml'))).toBe('<x/>');
  });
});

describe('readZip', () => {
  it('lee entradas comprimidas con deflate, como las guarda Excel', async () => {
    const files = await readZip(await deflatedZip([['xl/workbook.xml', '<workbook/>'.repeat(50)]]));
    expect(decode(files?.get('xl/workbook.xml'))).toBe('<workbook/>'.repeat(50));
  });

  it('devuelve null si no es un ZIP, está truncado o supera el tope descomprimido', async () => {
    expect(await readZip(new TextEncoder().encode('kind;code'))).toBeNull();
    const zip = zipStore([{ path: 'a.txt', content: 'hola' }]);
    expect(await readZip(zip.subarray(0, zip.length - 30))).toBeNull();
    expect(await readZip(zip, { maxBytes: 3 })).toBeNull();
    const bomb = await deflatedZip([['a.txt', 'x'.repeat(1000)]]);
    expect(await readZip(bomb, { maxBytes: 100 })).toBeNull();
  });
});
