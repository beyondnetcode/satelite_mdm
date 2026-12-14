import { SHIPPING_LINE_ROLE } from '@mdm/contracts';
import { mockUuid, type AuditRecord, type MdmMockStore, type PartyRecord } from './store.ts';

/*
 * DATOS DE EJEMPLO de naves y productos (PROP-MDM-009 §10, organizacion_arch#ADR-0301): el mock y SQL Server cuentan la misma historia
 * (`exportar-demo-simulador.mjs` lleva estas filas a `demo-simulador.json` y `seed-demo` las repite por los casos de uso).
 *
 *  - Navieras: NAVIERA-PACIFICO («Navipac») y LINEA-MARITIMA-ANDINA («Limarandina»), de `seed.ts`, con SHIPPING_LINE vigente desde
 *    2024-03-01; y NAVIERA-AUSTRAL, FICTICIA (RUC del tramo 2099… con dígito verificador válido, la convención de `seed.ts`), con el
 *    rol terminado el 2026-06-30: su nave se creó antes y ahora sale con `isEligible: false` (DA-9).
 *  - Los IMO tienen dígito de control válido y son de DEMOSTRACIÓN: pueden coincidir con un buque real y no salen de Development.
 *  - Productos: los diez de `sil-mock` con su código actual. Subpartidas NANDINA de demostración, sin verificar; la división 9 y el
 *    número ONU 2216 de la harina de pescado están por verificar con la fuente antes de usarlos fuera de demostración.
 */

const CREATED_BY = 'analista.mdm';
const OWNER = 'responsable.mdm';

/** Primera secuencia de las organizaciones de este módulo: lejos de `seed.ts` y de las instituciones portuarias (401…). */
const FIRST_SEQUENCE = 451;

/** NAVIERA-AUSTRAL: el caso de la naviera que pierde el rol (§10). */
export function createVesselProductParties(): PartyRecord[] {
  const sequence = FIRST_SEQUENCE;
  return [
    {
      id: mockUuid('b0000000', sequence),
      type: 'ORGANIZATION',
      code: 'NAVIERA-AUSTRAL',
      legalName: 'NAVIERA AUSTRAL S.A.C.',
      tradeName: 'Austral',
      status: 'Active',
      version: 2,
      identifiers: [
        { identifierId: mockUuid('c0000000', sequence * 10), countryCode: 'PE', schemeCode: 'PE-RUC', value: '20999000453', isPrimary: true, validFrom: '2024-03-01', validTo: null },
      ],
      roles: [{ roleId: mockUuid('d0000000', sequence * 10), roleTypeCode: SHIPPING_LINE_ROLE, status: 'Terminated', validFrom: '2024-03-01', validTo: '2026-06-30' }],
      establishments: [],
      createdAt: '2024-03-01T14:00:00.000+00:00',
      createdBy: 'carga-inicial',
      updatedAt: '2026-06-30T21:00:00.000+00:00',
      updatedBy: OWNER,
    },
  ];
}

/** Nave guardada (§4): lo que tendría `mdm_logistics.Vessels`. Mutable a propósito; nunca sale del mock. */
export interface VesselRecord extends AuditRecord {
  readonly vesselId: string;
  imoNumber: string;
  name: string;
  flagCountryCode: string;
  shippingLinePartyId: string;
  /** Copia de `Party.Code`, inmutable (INV-PTY-07). Nunca el nombre. */
  shippingLinePartyCode: string;
  callSign: string | null;
  mmsi: string | null;
  previousImoNumber: string | null;
  imoCorrectionReason: string | null;
  /** Historial de correcciones del IMO (`mdm_logistics.VesselImoCorrections`), en el orden en que se hicieron; solo se añade. */
  imoCorrections: VesselImoCorrectionRecord[];
  isActive: boolean;
  version: number;
}

/** Una corrección del IMO guardada: quién, cuándo, el IMO anterior, el nuevo y el motivo. */
export interface VesselImoCorrectionRecord {
  readonly previousImoNumber: string;
  readonly newImoNumber: string;
  readonly reason: string;
  readonly correctedBy: string;
  readonly correctedAt: string;
}

/** Una corrección del IMO de §10: el IMO que tenía la nave antes, el motivo y cuándo la hizo el Responsable de MDM. */
export interface ImoCorrectionSeed {
  readonly previousImoNumber: string;
  readonly reason: string;
  readonly correctedAt: string;
}

/** Un tipo del producto: el que se quita queda inactivo, nunca se borra. */
export interface ProductTypeLinkRecord {
  readonly code: string;
  isActive: boolean;
}

/** Producto guardado (§4): `mdm_logistics.Products` con sus `ProductProductTypes`. */
export interface ProductRecord extends AuditRecord {
  readonly productId: string;
  readonly code: string;
  name: string;
  technicalDescription: string | null;
  hsCode: string | null;
  productTypes: ProductTypeLinkRecord[];
  unitOfMeasureCode: string | null;
  storageTemperatureMinC: number | null;
  storageTemperatureMaxC: number | null;
  dangerousGoodsDivisionCode: string | null;
  unNumber: string | null;
  averageWeightKg: number | null;
  averageVolumeM3: number | null;
  isActive: boolean;
  version: number;
}

/** Una nave de §10: la naviera por `Party.Code`; `previousLine` es la del alta cuando cambió de naviera (versión 2). */
export interface VesselSeed {
  readonly imoNumber: string;
  readonly name: string;
  readonly flagCountryCode: string;
  readonly shippingLine: string;
  readonly callSign?: string;
  readonly mmsi?: string;
  readonly isActive: boolean;
  readonly previousLine?: string;
  /** Correcciones del IMO en el orden en que se hicieron: la nave nació con el `previousImoNumber` de la primera. */
  readonly imoCorrections?: readonly ImoCorrectionSeed[];
  readonly createdAt: string;
  readonly changedAt?: string;
}

/** La tabla de §10, en su orden. */
export const VESSEL_SEEDS: readonly VesselSeed[] = [
  { imoNumber: '9811012', name: 'Navipac Callao', flagCountryCode: 'PE', shippingLine: 'NAVIERA-PACIFICO', isActive: true, createdAt: '2024-03-05T15:00:00.000+00:00' },
  { imoNumber: '9811024', name: 'Navipac Paita', flagCountryCode: 'PA', shippingLine: 'NAVIERA-PACIFICO', isActive: true, createdAt: '2024-03-05T15:05:00.000+00:00' },
  {
    imoNumber: '9811036',
    name: 'Navipac Ilo',
    flagCountryCode: 'PE',
    shippingLine: 'NAVIERA-PACIFICO',
    isActive: false,
    createdAt: '2024-03-05T15:10:00.000+00:00',
    changedAt: '2026-02-16T15:00:00.000+00:00',
  },
  { imoNumber: '9811048', name: 'Andina Chancay', flagCountryCode: 'LR', shippingLine: 'LINEA-MARITIMA-ANDINA', isActive: true, createdAt: '2024-04-02T15:00:00.000+00:00' },
  {
    imoNumber: '9811050',
    name: 'Andina Salaverry',
    flagCountryCode: 'PA',
    shippingLine: 'LINEA-MARITIMA-ANDINA',
    callSign: 'HPAS7',
    mmsi: '352001234',
    isActive: true,
    createdAt: '2024-04-02T15:05:00.000+00:00',
  },
  // Antes, la «ONE Pacífico» del simulador de SIL, sin naviera: en MDM la naviera es obligatoria y se le asigna (§8, §10).
  // Además es la nave con historial de correcciones del IMO (VS-07): se dio de alta como 9811086, se corrigió a 9811098 y, al
  // contrastar con el registro de la OMI, a 9811062. Los tres IMO son de demostración, con dígito de control válido.
  {
    imoNumber: '9811062',
    name: 'Andina Pisco',
    flagCountryCode: 'PE',
    shippingLine: 'LINEA-MARITIMA-ANDINA',
    isActive: true,
    createdAt: '2024-04-02T15:10:00.000+00:00',
    imoCorrections: [
      { previousImoNumber: '9811086', reason: 'Error de digitación en el alta: se invirtieron dos cifras.', correctedAt: '2024-04-03T14:20:00.000+00:00' },
      { previousImoNumber: '9811098', reason: 'El registro de la OMI trae otro número para este casco.', correctedAt: '2025-09-15T16:45:00.000+00:00' },
    ],
  },
  // Creada con el rol vigente; la naviera lo perdió el 2026-06-30 y la nave no cambió (DA-9).
  { imoNumber: '9811074', name: 'Austral Mollendo', flagCountryCode: 'CL', shippingLine: 'NAVIERA-AUSTRAL', isActive: true, createdAt: '2025-05-12T15:00:00.000+00:00' },
  // Cambió de naviera: nació de NAVIERA-PACIFICO y pasó a LINEA-MARITIMA-ANDINA con un segundo PUT.
  {
    imoNumber: '9811206',
    name: 'Andina Ilo',
    flagCountryCode: 'PE',
    shippingLine: 'LINEA-MARITIMA-ANDINA',
    previousLine: 'NAVIERA-PACIFICO',
    isActive: true,
    createdAt: '2024-03-05T15:15:00.000+00:00',
    changedAt: '2026-08-03T15:00:00.000+00:00',
  },
];

/** Un producto de §10: los diez de `sil-mock` con su código, sus tipos y sus atributos de demostración. */
export interface ProductSeed {
  readonly code: string;
  readonly name: string;
  readonly productTypeCodes: readonly string[];
  readonly hsCode?: string;
  readonly technicalDescription?: string;
  readonly unitOfMeasureCode?: string;
  readonly storageTemperatureMinC?: number;
  readonly storageTemperatureMaxC?: number;
  readonly dangerousGoodsDivisionCode?: string;
  readonly unNumber?: string;
  readonly averageWeightKg?: number;
  readonly averageVolumeM3?: number;
  readonly isActive: boolean;
  readonly createdAt: string;
}

const FRESH = { storageTemperatureMinC: 0, storageTemperatureMaxC: 2 } as const;

export const PRODUCT_SEEDS: readonly ProductSeed[] = [
  { code: 'ESPARRAGO-FRESCO', name: 'Espárrago fresco', productTypeCodes: ['REFRIGERADO'], hsCode: '0709200000', ...FRESH, isActive: true, createdAt: '2024-03-06T15:00:00.000+00:00' },
  { code: 'UVA-FRESCA', name: 'Uva fresca', productTypeCodes: ['REFRIGERADO'], hsCode: '0806100000', storageTemperatureMinC: -0.5, storageTemperatureMaxC: 0.5, isActive: true, createdAt: '2024-03-06T15:01:00.000+00:00' },
  { code: 'ARANDANO', name: 'Arándano', productTypeCodes: ['REFRIGERADO'], hsCode: '0810400000', ...FRESH, isActive: true, createdAt: '2024-03-06T15:02:00.000+00:00' },
  {
    code: 'PALTA-HASS',
    name: 'Palta Hass',
    productTypeCodes: ['REFRIGERADO'],
    hsCode: '0804400000',
    storageTemperatureMinC: 5,
    storageTemperatureMaxC: 7,
    unitOfMeasureCode: 'TONNE',
    averageWeightKg: 22000,
    averageVolumeM3: 58.5,
    isActive: true,
    createdAt: '2024-03-06T15:03:00.000+00:00',
  },
  { code: 'MANGO', name: 'Mango', productTypeCodes: ['REFRIGERADO'], hsCode: '0804502000', storageTemperatureMinC: 10, storageTemperatureMaxC: 13, isActive: true, createdAt: '2024-03-06T15:04:00.000+00:00' },
  { code: 'CACAO-EN-GRANO', name: 'Cacao en grano', productTypeCodes: ['SECO'], hsCode: '1801001900', isActive: true, createdAt: '2024-03-06T15:05:00.000+00:00' },
  { code: 'POTA-CONGELADA', name: 'Pota congelada', productTypeCodes: ['CONGELADO'], hsCode: '0307430000', storageTemperatureMinC: -25, storageTemperatureMaxC: -18, isActive: true, createdAt: '2024-03-06T15:06:00.000+00:00' },
  {
    code: 'LANGOSTINO',
    name: 'Langostino',
    productTypeCodes: ['CONGELADO', 'REFRIGERADO'],
    hsCode: '0306171300',
    storageTemperatureMinC: -18,
    storageTemperatureMaxC: 2,
    isActive: true,
    createdAt: '2024-03-06T15:07:00.000+00:00',
  },
  {
    code: 'HARINA-DE-PESCADO',
    name: 'Harina de pescado',
    productTypeCodes: [],
    hsCode: '2301201000',
    technicalDescription: 'Harina de pescado estabilizada con antioxidante, en sacos.',
    dangerousGoodsDivisionCode: '9',
    unNumber: '2216',
    unitOfMeasureCode: 'TONNE',
    averageWeightKg: 25000,
    isActive: true,
    createdAt: '2024-03-06T15:08:00.000+00:00',
  },
  { code: 'QUINUA-PERLADA', name: 'Quinua perlada', productTypeCodes: ['SECO'], hsCode: '1008509000', isActive: false, createdAt: '2024-03-06T15:09:00.000+00:00' },
];

/** Tipos que la demostración ACTIVA (§10); RORO, CONS-AEREO y CONS-TERRESTRE quedan sin activar, pendientes de validar. */
export const DEMO_ACTIVE_PRODUCT_TYPES: readonly string[] = ['CONGELADO', 'REFRIGERADO', 'SECO'];
export const DEMO_ACTIVE_SHIPMENT_TYPES: readonly string[] = ['FCL-FCL', 'LCL-LCL', 'FCL-LCL', 'BREAKBULK'];
const TYPES_VALIDATED_AT = '2026-11-04T15:00:00.000+00:00';

/** Carga naves, productos y la validación de los tipos de §10. Una nave cuya naviera no está en el juego de datos no se carga. */
export function seedVesselsAndProducts(store: MdmMockStore): void {
  for (const code of DEMO_ACTIVE_PRODUCT_TYPES) validate(store.productTypes.get(code));
  for (const code of DEMO_ACTIVE_SHIPMENT_TYPES) validate(store.shipmentTypes.get(code));
  const parties = [...store.parties.values()];
  VESSEL_SEEDS.forEach((seed, index) => {
    const line = parties.find((party) => party.code === seed.shippingLine);
    if (line === undefined) return;
    const corrections = imoCorrectionsOf(seed);
    const vesselId = mockUuid('e1000000', index + 1);
    store.vessels.set(vesselId, {
      vesselId,
      imoNumber: seed.imoNumber,
      name: seed.name,
      flagCountryCode: seed.flagCountryCode,
      shippingLinePartyId: line.id,
      shippingLinePartyCode: line.code,
      callSign: seed.callSign ?? null,
      mmsi: seed.mmsi ?? null,
      ...lastCorrectionOf(corrections),
      imoCorrections: corrections,
      isActive: seed.isActive,
      version: 1 + corrections.length + (seed.changedAt === undefined ? 0 : 1),
      createdAt: seed.createdAt,
      createdBy: CREATED_BY,
      ...lastWriteOf(seed, corrections),
    });
  });
  PRODUCT_SEEDS.forEach((seed, index) => {
    const productId = mockUuid('e2000000', index + 1);
    store.products.set(productId, {
      productId,
      code: seed.code,
      name: seed.name,
      technicalDescription: orNull(seed.technicalDescription),
      hsCode: orNull(seed.hsCode),
      productTypes: seed.productTypeCodes.map((code) => ({ code, isActive: true })),
      unitOfMeasureCode: orNull(seed.unitOfMeasureCode),
      storageTemperatureMinC: orNull(seed.storageTemperatureMinC),
      storageTemperatureMaxC: orNull(seed.storageTemperatureMaxC),
      dangerousGoodsDivisionCode: orNull(seed.dangerousGoodsDivisionCode),
      unNumber: orNull(seed.unNumber),
      averageWeightKg: orNull(seed.averageWeightKg),
      averageVolumeM3: orNull(seed.averageVolumeM3),
      isActive: seed.isActive,
      version: seed.isActive ? 1 : 2,
      createdAt: seed.createdAt,
      createdBy: CREATED_BY,
      updatedAt: seed.isActive ? null : '2026-03-02T15:00:00.000+00:00',
      updatedBy: seed.isActive ? null : CREATED_BY,
    });
  });
}

/** El historial de una nave de §10: cada corrección lleva al IMO anterior de la siguiente, y la última, al IMO vigente. Solo las hace el Responsable de MDM. */
function imoCorrectionsOf(seed: VesselSeed): VesselImoCorrectionRecord[] {
  const seeds = seed.imoCorrections ?? [];
  return seeds.map((correction, index) => ({
    previousImoNumber: correction.previousImoNumber,
    newImoNumber: seeds[index + 1]?.previousImoNumber ?? seed.imoNumber,
    reason: correction.reason,
    correctedBy: OWNER,
    correctedAt: correction.correctedAt,
  }));
}

/** La copia de la última corrección que la fila de la nave guarda para la ficha; sin correcciones, nada. */
function lastCorrectionOf(corrections: readonly VesselImoCorrectionRecord[]): Pick<VesselRecord, 'previousImoNumber' | 'imoCorrectionReason'> {
  const last = corrections.at(-1);
  return last === undefined ? { previousImoNumber: null, imoCorrectionReason: null } : { previousImoNumber: last.previousImoNumber, imoCorrectionReason: last.reason };
}

/** La última escritura de la nave: su cambio de naviera o de estado si lo tuvo; si no, su última corrección del IMO; si no, ninguna. */
function lastWriteOf(seed: VesselSeed, corrections: readonly VesselImoCorrectionRecord[]): Pick<VesselRecord, 'updatedAt' | 'updatedBy'> {
  if (seed.changedAt !== undefined) return { updatedAt: seed.changedAt, updatedBy: CREATED_BY };
  const last = corrections.at(-1);
  return last === undefined ? { updatedAt: null, updatedBy: null } : { updatedAt: last.correctedAt, updatedBy: last.correctedBy };
}

/** Un dato opcional de la siembra, como lo guarda el almacén: sin valor es `null`. */
function orNull<T>(value: T | undefined): T | null {
  return value ?? null;
}

/** La primera activación de un tipo sembrado es su validación por el responsable de MDM (API-MDM-005 §2). */
function validate(record: { status: 'Active' | 'Inactive'; firstActivatedAt: string | null; firstActivatedBy: string | null; version: number; updatedAt: string | null; updatedBy: string | null } | undefined): void {
  if (record === undefined || record.status === 'Active') return;
  record.status = 'Active';
  record.firstActivatedAt = TYPES_VALIDATED_AT;
  record.firstActivatedBy = OWNER;
  record.version += 1;
  record.updatedAt = TYPES_VALIDATED_AT;
  record.updatedBy = OWNER;
}
