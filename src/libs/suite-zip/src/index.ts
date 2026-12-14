/*
 * ZIP DE PLATAFORMA sin React ni dependencias (S-07): escribir un ZIP sin compresión (`zipStore`, el paquete de los
 * .xlsx que genera el navegador) y leer uno guardado por otra herramienta (`readZip`, p. ej. un .xlsx de Excel). Lo usan
 * `@suite/ui` (exportación de tablas) y `@mdm/mock` (plantilla e importación de las clases IMO).
 */
export { crc32, zipStore, type ZipEntry } from './zip-store.ts';
export { hasZipSignature, readZip, type ReadZipOptions } from './zip-read.ts';
