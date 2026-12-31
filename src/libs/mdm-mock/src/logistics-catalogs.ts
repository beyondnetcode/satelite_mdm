import type { LogisticsStatus, ShipmentModality } from '@mdm/contracts';
import type { AuditRecord } from './store.ts';

/*
 * Registros de los catálogos de operación logística (API-MDM-005 0.3.0 §3.1 a §3.5) y su carga inicial. Mutables a
 * propósito; nunca salen del mock (`logistics-writes.ts` arma la respuesta).
 */

export interface LogisticsRecord extends AuditRecord {
  readonly code: string;
  name: string;
  /** `null`: sin fecha de inicio (la carga inicial de contenedor de `mdm-api` no la fija). */
  validFrom: string | null;
  validTo: string | null;
  status: LogisticsStatus;
  /** De la carga inicial: nace inactivo y pendiente de validar (RC-06). */
  readonly seeded: boolean;
  firstActivatedAt: string | null;
  firstActivatedBy: string | null;
  version: number;
}

export interface OperationTypeRecord extends LogisticsRecord {
  /** `null`: régimen por decidir (sembrado de `TRANSPORTE` y `DISTRIBUCION`, G-1020). */
  regimeCode: string | null;
  customsCode: string | null;
}

export interface OperationRegimeRecord extends LogisticsRecord {
  readonly countryCode: string;
  axis: string;
}

/** CT: «Refrigerado» queda fijo tras la primera activación (§3.3). */
export interface ContainerTypeRecord extends LogisticsRecord {
  isReefer: boolean;
}

/** CZ: los pies quedan fijos tras la primera activación; el TEU no se guarda, se calcula al responder (§3.4). */
export interface ContainerSizeRecord extends LogisticsRecord {
  feet: number;
}

/** CX: solo código, nombre y vigencia (§3.5). */
export type ContainerTechnologyRecord = LogisticsRecord;

/** PT: código, nombre y vigencia (§3.10, propuesta 0.7.0). */
export type ProductTypeRecord = LogisticsRecord;

/** ST: con su modalidad, una de las ocho (§3.11, propuesta 0.7.0). */
export interface ShipmentTypeRecord extends LogisticsRecord {
  modality: ShipmentModality;
}

const SEEDED_AT = '2026-11-03T14:00:00.000+00:00';
const SEED_FROM = '2026-11-01';

function seeded(code: string, name: string, validFrom: string | null = SEED_FROM) {
  return {
    code,
    name,
    validFrom,
    validTo: null,
    status: 'Inactive' as const,
    seeded: true,
    firstActivatedAt: null,
    firstActivatedBy: null,
    version: 1,
    createdAt: SEEDED_AT,
    createdBy: 'mdm-seed',
    updatedAt: null,
    updatedBy: null,
  };
}

/**
 * Regímenes del Perú (API-MDM-005 §3.2, _propuesta_ 0292-D3.2): cuatro aduaneros y cabotaje, que es comercial. Todos
 * sembrados sin activar y pendientes de validar (decisión del propietario del 2026-11-03). Son los de `mdm-api`.
 */
export const OPERATION_REGIMES: readonly OperationRegimeRecord[] = [
  { ...seeded('IMPORT', 'Importación'), countryCode: 'PE', axis: 'CUSTOMS' },
  { ...seeded('EXPORT', 'Exportación'), countryCode: 'PE', axis: 'CUSTOMS' },
  { ...seeded('TRANSSHIPMENT', 'Transbordo'), countryCode: 'PE', axis: 'CUSTOMS' },
  { ...seeded('CUSTOMS-TRANSIT', 'Tránsito aduanero'), countryCode: 'PE', axis: 'CUSTOMS' },
  { ...seeded('CABOTAGE', 'Cabotaje'), countryCode: 'PE', axis: 'COMMERCIAL' },
];

/**
 * Tipos de operación: los cinco que SIL ya usa (D-013, 0292-D6) y tres más de la carga inicial de `mdm-api`. El régimen
 * de `TRANSPORTE` y `DISTRIBUCION` está por decidir (G-1020); `BL-DIRECTO` es mecánicamente una importación (RF-PLA-015).
 * Código aduanero solo donde hay destinación directa de la DAM, verificado contra el instructivo DESPA-IT.00.04 v2 de 2010
 * (D-1062, como la migración `OperationTypeSunatCodes` de `mdm-api`): `EXPO` 40, `IMPO` 10 y `TRANSITO` 80. Todos sin activar.
 */
export const OPERATION_TYPES: readonly OperationTypeRecord[] = [
  { ...seeded('EXPO', 'Exportación'), regimeCode: 'EXPORT', customsCode: '40' },
  { ...seeded('IMPO', 'Importación'), regimeCode: 'IMPORT', customsCode: '10' },
  { ...seeded('BL-DIRECTO', 'Importación con BL directo'), regimeCode: 'IMPORT', customsCode: null },
  { ...seeded('TRANSPORTE', 'Transporte'), regimeCode: null, customsCode: null },
  { ...seeded('DISTRIBUCION', 'Distribución'), regimeCode: null, customsCode: null },
  { ...seeded('TRANSBORDO', 'Transbordo'), regimeCode: 'TRANSSHIPMENT', customsCode: null },
  { ...seeded('CABOTAJE', 'Cabotaje'), regimeCode: 'CABOTAGE', customsCode: null },
  { ...seeded('TRANSITO', 'Tránsito aduanero'), regimeCode: 'CUSTOMS-TRANSIT', customsCode: '80' },
];

/**
 * Catálogos de contenedor (API-MDM-005 §3.3 a §3.5, 0292-D1.2 a D1.4): la carga inicial que pidió el propietario, toda
 * sin activar y pendiente de validar. `RF` y `RH` son refrigerados; el alto (high cube) es del tipo, no del tamaño.
 * Códigos, nombres y vigencia (sin fecha de inicio) son los de la migración `ContainerCatalogs` de `mdm-api`.
 */
const containerSeed = (code: string, name: string) => seeded(code, name, null);

export const CONTAINER_TYPES: readonly ContainerTypeRecord[] = [
  { ...containerSeed('DV', 'Seco estándar'), isReefer: false },
  { ...containerSeed('HC', 'Seco high cube'), isReefer: false },
  { ...containerSeed('RF', 'Refrigerado'), isReefer: true },
  { ...containerSeed('RH', 'Refrigerado high cube'), isReefer: true },
];

export const CONTAINER_SIZES: readonly ContainerSizeRecord[] = [
  { ...containerSeed('20', '20 pies'), feet: 20 },
  { ...containerSeed('40', '40 pies'), feet: 40 },
];

export const CONTAINER_TECHNOLOGIES: readonly ContainerTechnologyRecord[] = [
  containerSeed('CONV', 'Convencional'),
  containerSeed('CA', 'Atmósfera controlada'),
  containerSeed('MA', 'Atmósfera modificada'),
];

/**
 * Tipo de producto y tipo de embarque (API-MDM-005 0.7.0 §3.10 y §3.11, propuesta): los códigos que sembraba SIL, todos
 * sin activar y pendientes de validar, como la migración `ProductAndShipmentTypes` de `mdm-api`.
 */
export const PRODUCT_TYPES: readonly ProductTypeRecord[] = [
  containerSeed('CONGELADO', 'Congelado'),
  containerSeed('REFRIGERADO', 'Refrigerado'),
  containerSeed('SECO', 'Seco'),
];

export const SHIPMENT_TYPES: readonly ShipmentTypeRecord[] = [
  { ...containerSeed('FCL-FCL', 'FCL/FCL'), modality: 'FCL_FCL' },
  { ...containerSeed('LCL-LCL', 'LCL/LCL'), modality: 'LCL_LCL' },
  { ...containerSeed('FCL-LCL', 'FCL/LCL'), modality: 'FCL_LCL' },
  { ...containerSeed('BREAKBULK', 'Carga fraccionada'), modality: 'BREAKBULK' },
  { ...containerSeed('RORO', 'Ro-Ro'), modality: 'RORO' },
  { ...containerSeed('CONS-AEREO', 'Consolidado aéreo'), modality: 'AIR_CONSOLIDATED' },
  { ...containerSeed('CONS-TERRESTRE', 'Consolidado terrestre'), modality: 'LAND_CONSOLIDATED' },
];
