import type { LogisticsRecord } from './logistics-catalogs.ts';

/*
 * Clases IMO del simulador (API-MDM-005 0.6.0 §3.7 a §3.9): las 9 categorías y los 20 IMO oficiales, con los mismos
 * códigos, nombres y descripciones que `onu-clases-divisiones-peligro.csv` de `mdm-api` (la siembra del migrador), y
 * encima la historia de demostración —qué se validó, qué se desactivó y qué se editó— que también siembra SQL Server
 * en Desarrollo (`scripts/mdm-dev/exportar-demo-simulador.mjs`, `catalogs.dangerousGoods*`). Mutables a propósito;
 * nunca salen del mock (`dangerous-goods-writes.ts` arma la respuesta).
 */

export interface DangerousGoodsClassRecord extends LogisticsRecord {
  description: string | null;
  /** Fijo: ni el `PUT` ni la importación lo cambian. */
  readonly hasDivisions: boolean;
  deactivationReason: string | null;
}

export interface DangerousGoodsDivisionRecord extends LogisticsRecord {
  readonly classCode: string;
  description: string | null;
  deactivationReason: string | null;
}

interface OfficialClass {
  readonly code: string;
  readonly name: string;
  readonly description: string;
  readonly hasDivisions: boolean;
}

interface OfficialDivision {
  readonly code: string;
  readonly name: string;
  readonly description: string;
}

/** Descripción compartida por la clase sin divisiones y su único IMO (filas `CLASS` y `DIVISION` del CSV). */
const LIQUIDS = 'Líquidos, mezclas de líquidos o líquidos con sólidos que desprenden vapores inflamables a 60 °C o menos en ensayo en vaso cerrado.';
const RADIOACTIVE = 'Material que contiene radionucleidos cuya concentración de actividad y actividad total del envío superan los valores que fija la reglamentación.';
const CORROSIVE = 'Sustancias que por su acción química dañan la piel o, en caso de fuga, dañan o destruyen otras mercancías o los medios de transporte.';
const MISCELLANEOUS = 'Sustancias y objetos que durante el transporte presentan un peligro no contemplado en las demás clases, incluidas las sustancias peligrosas para el medio ambiente.';

/** Filas `CLASS` de la siembra oficial (Reglamentación Modelo ONU, parte 2). */
export const OFFICIAL_DANGEROUS_GOODS_CLASSES: readonly OfficialClass[] = [
  { code: '1', name: 'Explosivos', hasDivisions: true, description: 'Sustancias y objetos explosivos, incluidas las pirotécnicas, que por reacción química pueden desprender gases a una temperatura, presión y velocidad capaces de causar daños.' },
  { code: '2', name: 'Gases', hasDivisions: true, description: 'Sustancias que a 50 °C tienen una presión de vapor superior a 300 kPa o que son completamente gaseosas a 20 °C y 101,3 kPa.' },
  { code: '3', name: 'Líquidos inflamables', hasDivisions: false, description: LIQUIDS },
  {
    code: '4',
    name: 'Sólidos inflamables, sustancias que pueden experimentar combustión espontánea, sustancias que, en contacto con el agua, desprenden gases inflamables',
    hasDivisions: true,
    description: 'Sólidos inflamables, sustancias que pueden experimentar combustión espontánea y sustancias que, en contacto con el agua, desprenden gases inflamables.',
  },
  { code: '5', name: 'Sustancias comburentes y peróxidos orgánicos', hasDivisions: true, description: 'Sustancias comburentes y peróxidos orgánicos.' },
  { code: '6', name: 'Sustancias tóxicas y sustancias infecciosas', hasDivisions: true, description: 'Sustancias tóxicas y sustancias infecciosas.' },
  { code: '7', name: 'Material radiactivo', hasDivisions: false, description: RADIOACTIVE },
  { code: '8', name: 'Sustancias corrosivas', hasDivisions: false, description: CORROSIVE },
  { code: '9', name: 'Sustancias y objetos peligrosos varios, incluidas las sustancias peligrosas para el medio ambiente', hasDivisions: false, description: MISCELLANEOUS },
];

/** Filas `DIVISION` de la siembra oficial; la categoría es el dígito anterior al punto. */
export const OFFICIAL_DANGEROUS_GOODS_DIVISIONS: readonly OfficialDivision[] = [
  { code: '1.1', name: 'Explosivos con peligro de explosión en masa', description: 'Sustancias y objetos que presentan un peligro de explosión en masa.' },
  { code: '1.2', name: 'Explosivos con peligro de proyección', description: 'Sustancias y objetos que presentan un peligro de proyección sin peligro de explosión en masa.' },
  {
    code: '1.3',
    name: 'Explosivos con peligro de incendio',
    description: 'Sustancias y objetos que presentan un peligro de incendio y un peligro menor de explosión o un peligro menor de proyección, o ambos, pero no un peligro de explosión en masa.',
  },
  { code: '1.4', name: 'Explosivos sin peligro apreciable', description: 'Sustancias y objetos que no presentan peligro apreciable.' },
  { code: '1.5', name: 'Sustancias muy insensibles con peligro de explosión en masa', description: 'Sustancias muy insensibles que presentan un peligro de explosión en masa.' },
  { code: '1.6', name: 'Objetos sumamente insensibles', description: 'Objetos sumamente insensibles que no presentan peligro de explosión en masa.' },
  {
    code: '2.1',
    name: 'Gases inflamables',
    description: 'Gases que a 20 °C y 101,3 kPa son inflamables en mezcla de 13 % o menos con el aire, o tienen un rango de inflamabilidad de al menos 12 puntos porcentuales.',
  },
  {
    code: '2.2',
    name: 'Gases no inflamables, no tóxicos',
    description: 'Gases asfixiantes o comburentes, o que no entran en las otras divisiones, transportados a 200 kPa o más a 20 °C o como líquidos refrigerados.',
  },
  { code: '2.3', name: 'Gases tóxicos', description: 'Gases tóxicos o corrosivos para las personas, que suponen un riesgo para la salud.' },
  { code: '3', name: 'Líquidos inflamables', description: LIQUIDS },
  {
    code: '4.1',
    name: 'Sólidos inflamables, sustancias de reacción espontánea, sólidos explosivos insensibilizados y sustancias polimerizantes',
    description:
      'Sólidos que se inflaman con facilidad o que pueden provocar o activar incendios por fricción, sustancias que reaccionan espontáneamente, explosivos sólidos insensibilizados y sustancias polimerizantes.',
  },
  {
    code: '4.2',
    name: 'Sustancias que pueden experimentar combustión espontánea',
    description: 'Sustancias que pueden calentarse espontáneamente en las condiciones normales de transporte o al entrar en contacto con el aire, y que pueden inflamarse.',
  },
  {
    code: '4.3',
    name: 'Sustancias que, en contacto con el agua, desprenden gases inflamables',
    description: 'Sustancias que, por reacción con el agua, pueden inflamarse espontáneamente o desprender gases inflamables en cantidades peligrosas.',
  },
  {
    code: '5.1',
    name: 'Sustancias comburentes',
    description: 'Sustancias que, sin ser necesariamente combustibles por sí mismas, pueden causar o facilitar la combustión de otras, en general liberando oxígeno.',
  },
  { code: '5.2', name: 'Peróxidos orgánicos', description: 'Sustancias orgánicas que contienen la estructura bivalente -O-O- y son térmicamente inestables.' },
  { code: '6.1', name: 'Sustancias tóxicas', description: 'Sustancias que pueden causar la muerte, lesiones graves o daños a la salud humana si se ingieren, se inhalan o entran en contacto con la piel.' },
  { code: '6.2', name: 'Sustancias infecciosas', description: 'Sustancias que se sabe o se cree que contienen agentes patógenos.' },
  { code: '7', name: 'Material radiactivo', description: RADIOACTIVE },
  { code: '8', name: 'Sustancias corrosivas', description: CORROSIVE },
  { code: '9', name: 'Sustancias y objetos peligrosos varios, incluidas las sustancias peligrosas para el medio ambiente', description: MISCELLANEOUS },
];

/**
 * Estado de demostración de un valor sembrado, con la forma que copia `exportar-demo-simulador.mjs` a
 * `catalogs.dangerousGoodsClasses` y `catalogs.dangerousGoodsDivisions`: lo que el migrador repite por los casos de uso.
 * `description` solo si se editó tras la siembra; `validTo` solo si se fijó.
 */
export interface DangerousGoodsDemoEntry {
  readonly code: string;
  readonly isActive: boolean;
  readonly firstActivatedAt?: string;
  readonly firstActivatedBy?: string;
  readonly deactivationReason?: string;
  readonly validFrom?: string;
  readonly validTo?: string;
  readonly description?: string;
}

export interface DangerousGoodsDemo {
  readonly classes: readonly DangerousGoodsDemoEntry[];
  readonly divisions: readonly DangerousGoodsDemoEntry[];
}

/** La responsable de MDM de las cuentas de prueba valida lo sembrado (§2; `SERVICE_ACTORS.carmen`). */
const OWNER = 'carmen.rios';
const SEEDED_AT = '2026-11-04T14:00:00.000+00:00';
const VALIDATED_AT = '2026-11-05T15:00:00.000+00:00';
/** Desactivaciones y ediciones de la demostración, después de validar. */
const CHANGED_AT = '2026-11-06T15:00:00.000+00:00';
const NO_RADIOACTIVE = 'Organización no opera material radiactivo';

const validated = (code: string): DangerousGoodsDemoEntry => ({ code, isActive: true, firstActivatedAt: VALIDATED_AT, firstActivatedBy: OWNER });
const pending = (code: string): DangerousGoodsDemoEntry => ({ code, isActive: false });
const withdrawn = (code: string, reason: string): DangerousGoodsDemoEntry => ({ ...validated(code), isActive: false, deactivationReason: reason });

/**
 * Historia de la demostración (todos los casos de la pantalla): pendientes de validar, validados, desactivados tras
 * estar activos con su motivo, uno editado y uno vencido (observado). Cumple `seed-conformance`: todo IMO activo tiene
 * su categoría activa.
 */
export const DANGEROUS_GOODS_DEMO: DangerousGoodsDemo = {
  classes: [
    pending('1'),
    validated('2'),
    validated('3'),
    validated('4'),
    validated('5'),
    validated('6'),
    withdrawn('7', NO_RADIOACTIVE),
    validated('8'),
    {
      ...validated('9'),
      description:
        'Sustancias y objetos que durante el transporte presentan un peligro no contemplado en las demás clases, como las baterías de litio, el hielo seco y las sustancias peligrosas para el medio ambiente.',
    },
  ],
  divisions: [
    ...['1.1', '1.2', '1.3', '1.4', '1.5', '1.6'].map(pending),
    validated('2.1'),
    validated('2.2'),
    pending('2.3'),
    validated('3'),
    validated('4.1'),
    validated('4.2'),
    { ...validated('4.3'), validTo: '2026-10-31' },
    validated('5.1'),
    withdrawn('5.2', 'Sin operaciones con peróxidos orgánicos'),
    validated('6.1'),
    pending('6.2'),
    withdrawn('7', NO_RADIOACTIVE),
    validated('8'),
    validated('9'),
  ],
};

/** Estado y auditoría del sembrado tras aplicar su historia: validar, desactivar y editar suben cada uno la versión. */
function history(entry: DangerousGoodsDemoEntry, official: { readonly description: string }) {
  const base = { firstActivatedAt: null, firstActivatedBy: null, deactivationReason: null, validFrom: null, validTo: null, description: official.description };
  const { firstActivatedAt, firstActivatedBy, deactivationReason, validFrom, validTo, description } = { ...base, ...entry };
  const validated = firstActivatedAt !== null;
  const deactivated = validated && !entry.isActive;
  const edited = entry.description !== undefined || validFrom !== null || validTo !== null;
  const touched = deactivated || edited;
  return {
    status: entry.isActive ? ('Active' as const) : ('Inactive' as const),
    seeded: true,
    firstActivatedAt,
    firstActivatedBy,
    version: 1 + [validated, deactivated, edited].filter(Boolean).length,
    createdAt: SEEDED_AT,
    createdBy: 'mdm-seed',
    updatedAt: touched ? CHANGED_AT : firstActivatedAt,
    updatedBy: validated ? OWNER : null,
    validFrom,
    validTo,
    description,
    deactivationReason,
  };
}

/** Lo que no figura en la historia sigue como lo dejó la siembra: sin activar y pendiente de validar. */
const demoOf = (entries: readonly DangerousGoodsDemoEntry[], code: string): DangerousGoodsDemoEntry => entries.find((entry) => entry.code === code) ?? pending(code);

export function seedDangerousGoodsClasses(demo: DangerousGoodsDemo = DANGEROUS_GOODS_DEMO): DangerousGoodsClassRecord[] {
  return OFFICIAL_DANGEROUS_GOODS_CLASSES.map((item) => ({ code: item.code, name: item.name, hasDivisions: item.hasDivisions, ...history(demoOf(demo.classes, item.code), item) }));
}

export function seedDangerousGoodsDivisions(demo: DangerousGoodsDemo = DANGEROUS_GOODS_DEMO): DangerousGoodsDivisionRecord[] {
  return OFFICIAL_DANGEROUS_GOODS_DIVISIONS.map((item) => ({
    code: item.code,
    classCode: item.code.slice(0, 1),
    name: item.name,
    ...history(demoOf(demo.divisions, item.code), item),
  }));
}
