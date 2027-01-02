import type { DetractionCode, MeasurementSystem, ServiceCatalogEntry, TaxAffectationType, UnitDimension, UnitMeasure, UnitOfMeasure } from '@mdm/contracts';

/*
 * CATÁLOGOS DEL MAESTRO DE SERVICIOS (SC-01 a SC-05, API-MDM-004 §3.8). Fuentes oficiales consultadas el 2026-10-27
 * (G-682):
 * - Catálogos 03, 07 y 54: SUNAT, Anexo N.° 8 «Catálogo de códigos», Anexo VII de la RS 117-2017/SUNAT
 *   (https://www.sunat.gob.pe/legislacion/superin/2017/anexoVII-117-2017.pdf). El 03 remite a UN/ECE Rec. 20 rev. 4.
 * - Tasas de detracción: Anexo 3 de la RS 183-2004/SUNAT, con el 12 % de la RS 071-2018/SUNAT para los numerales 1, 3,
 *   5 y 10 desde el 01/04/2018 (https://ww3.sunat.gob.pe/legislacion/superin/2018/071-2018.pdf;
 *   https://orientacion.sunat.gob.pe/3142-03-en-la-prestacion-de-servicios-empresas). El transporte de bienes por vía
 *   terrestre va por la RS 073-2006/SUNAT al 4 % (RS 158-2006/SUNAT;
 *   https://orientacion.sunat.gob.pe/detracciones-en-el-transporte-de-bienes-por-via-terrestre).
 * Lo que no viene de la fuente es del mock: las categorías, las unidades propias y los perfiles (SC-01, SC-02, SC-05),
 * qué filas están desactivadas (cada catálogo lleva al menos una, para ver cómo se comporta lo que ya no se ofrece) y
 * el código 027 del transporte de carga, que no figura en el catálogo 54 de 2017.
 */

function entry(code: string, name: string, isActive = true, description: string | null = null): ServiceCatalogEntry {
  return { code, name, description, isActive, version: 1 };
}

/** SC-01 (`SU-SRV-04`). */
export const SERVICE_CATEGORIES: readonly ServiceCatalogEntry[] = [
  entry('TRANSPORT', 'Transporte'),
  entry('CUSTOMS', 'Aduanas'),
  entry('PORT_TERMINAL', 'Puerto y terminal'),
  entry('WAREHOUSING', 'Almacenaje'),
  entry('DOCUMENTATION', 'Documentación'),
  entry('AGENCY', 'Agenciamiento'),
  entry('OTHER', 'Otros'),
  entry('INSURANCE', 'Seguros', false, 'Desactivada: los seguros se contratan fuera del maestro.'),
];

/** `[UN/ECE Rec. 20, SUNAT catálogo 03]`: el segundo es el código tributario de Perú, el único país con catálogo verificado. */
type UnitCodes = readonly [string | null, string | null];

function unit(code: string, name: string, [unEce20Code, sunatCode]: UnitCodes, measure: UnitMeasure): UnitOfMeasure {
  return { ...entry(code, name), unEce20Code, taxCodes: sunatCode === null ? [] : [{ countryCode: 'PE', code: sunatCode }], ...measure };
}

/** Lo que vale una unidad en la de referencia de su magnitud (D-068): `KGM`, `MTR`, `MTQ` o `SEC`. */
const measured = (dimension: UnitDimension, referenceUnEce20Code: string, factor: string, measurementSystem: MeasurementSystem | null): UnitMeasure => ({
  dimension,
  measurementSystem,
  conversion: { referenceUnEce20Code, factor },
});
const counted: UnitMeasure = { dimension: 'count', measurementSystem: null, conversion: null };

/**
 * SC-02 (`SU-SRV-05`): el catálogo 03 de SUNAT es la Rec. 20, así que el código SUNAT es el mismo salvo «Servicio»,
 * que en el comprobante suele ir como `ZZ`. «Contenedor» no tiene código propio en la Rec. 20 (supuesto del modelo).
 * Las imperiales (D-068) van sin código SUNAT: no se verificó contra el catálogo 03. Sus factores son exactos por definición
 * (libra y yarda internacionales de 1959).
 */
export const UNITS_OF_MEASURE: readonly UnitOfMeasure[] = [
  unit('SERVICE', 'Servicio', ['E48', 'ZZ'], counted),
  unit('CONTAINER', 'Contenedor', [null, null], counted),
  unit('TRIP', 'Viaje', ['E54', 'E54'], counted),
  unit('TONNE', 'Tonelada', ['TNE', 'TNE'], measured('mass', 'KGM', '1000', 'metric')),
  unit('POUND', 'Libra', ['LBR', null], measured('mass', 'KGM', '0.45359237', 'imperial')),
  unit('DAY', 'Día', ['DAY', 'DAY'], measured('time', 'SEC', '86400', null)),
  unit('CUBIC_METER', 'Metro cúbico', ['MTQ', 'MTQ'], measured('volume', 'MTQ', '1', 'metric')),
  unit('CUBIC_FOOT', 'Pie cúbico', ['FTQ', null], measured('volume', 'MTQ', '0.028316846592', 'imperial')),
  unit('KILOMETER', 'Kilómetro', ['KMT', null], measured('length', 'MTR', '1000', 'metric')),
  unit('MILE', 'Milla', ['SMI', null], measured('length', 'MTR', '1609.344', 'imperial')),
  unit('HOUR', 'Hora', ['HUR', 'HUR'], measured('time', 'SEC', '3600', null)),
  { ...unit('PALLET', 'Paleta', ['PX', 'PX'], counted), isActive: false },
];

/**
 * Ficha de la carga inicial de los catálogos tributarios (API-MDM-004 0.10.0), como en `mdm-api`: sembrados y sin primera
 * activación anotada, aunque estén activos (los servicios ya los usan); los verifica el responsable contra SUNAT (G-682).
 */
const SEEDED = { seeded: true, firstActivatedAt: null, firstActivatedBy: null, verifiedAt: null, verifiedBy: null } as const;

function affectation(officialCode: string, name: string, isActive = true): TaxAffectationType {
  return { ...entry(`PE-${officialCode}`, name, isActive), ...SEEDED, countryCode: 'PE', officialCode };
}

/**
 * SC-03 de Perú: catálogo 07 completo, con la descripción del Anexo VII de la RS 117-2017 al pie de la letra (como `mdm-api`, D-962). El IVAP (17) está desactivado solo en el mock, para
 * probar una fila inactiva.
 */
export const TAX_AFFECTATION_TYPES: readonly TaxAffectationType[] = [
  affectation('10', 'Gravado - Operación Onerosa'),
  affectation('11', 'Gravado – Retiro por premio'),
  affectation('12', 'Gravado – Retiro por donación'),
  affectation('13', 'Gravado – Retiro'),
  affectation('14', 'Gravado – Retiro por publicidad'),
  affectation('15', 'Gravado – Bonificaciones'),
  affectation('16', 'Gravado – Retiro por entrega a trabajadores'),
  affectation('17', 'Gravado – IVAP', false),
  affectation('20', 'Exonerado - Operación Onerosa'),
  affectation('21', 'Exonerado – Transferencia Gratuita'),
  affectation('30', 'Inafecto - Operación Onerosa'),
  affectation('31', 'Inafecto – Retiro por Bonificación'),
  affectation('32', 'Inafecto – Retiro'),
  affectation('33', 'Inafecto – Retiro por Muestras Médicas'),
  affectation('34', 'Inafecto - Retiro por Convenio Colectivo'),
  affectation('35', 'Inafecto – Retiro por premio'),
  affectation('36', 'Inafecto - Retiro por publicidad'),
  affectation('40', 'Exportación'),
];

/** Desde el 01/04/2018: el 12 % de la RS 071-2018/SUNAT, la única entrada en vigor citada en la cabecera. */
const RS_071_2018 = '2018-04-01';

/**
 * `rates`: los tramos con vigencia (0.10.0). Solo lleva tramo la tasa cuya entrada en vigor está citada (RS 071-2018); el
 * resto conserva su tasa del Anexo 3 en el comentario y queda **sin tramo** (`ratePercent` nulo) hasta que el responsable
 * la cargue con SC-23: el simulador no inventa fechas de vigencia (G-682). `ratePercent` lo calcula la lectura.
 */
function detraction(officialCode: string, name: string, rateSince: string | null, isActive = true): DetractionCode {
  const rates = rateSince === null ? [] : [{ ratePercent: 12, validFrom: rateSince, validTo: null }];
  return { ...entry(`PE-${officialCode}`, name, isActive), ...SEEDED, countryCode: 'PE', officialCode, ratePercent: null, rates };
}

/**
 * SC-04 de Perú: los servicios del catálogo 54 (numeral del Anexo 3 entre corchetes y su tasa vigente en el comentario).
 * Siguen los bienes del catálogo, como en `mdm-api` (D-962). La comisión mercantil está desactivada en el mock.
 */
export const DETRACTION_CODES: readonly DetractionCode[] = [
  detraction('012', 'Intermediación laboral y tercerización', RS_071_2018), // [1] 12 %
  detraction('019', 'Arrendamiento de bienes muebles', null), // [2] 10 %
  detraction('020', 'Mantenimiento y reparación de bienes muebles', RS_071_2018), // [3] 12 %
  detraction('021', 'Movimiento de carga', null), // [4] 10 %
  detraction('022', 'Otros servicios empresariales', RS_071_2018), // [5] 12 %
  detraction('024', 'Comisión mercantil', null, false), // [6] 10 %
  detraction('025', 'Fabricación de bienes por encargo', null), // [7] 10 %
  detraction('026', 'Servicio de transporte de personas', null), // [8] 10 %
  detraction('030', 'Contratos de construcción', null), // [9] 4 %
  detraction('037', 'Demás servicios gravados con el IGV', RS_071_2018), // [10] 12 %
  detraction('027', 'Servicio de transporte de carga', null), // 4 %, RS 073-2006; código sin verificar en el catálogo 54
  // Bienes del catálogo 54 (Anexo VII de la RS 117-2017, D-962): el anexo no trae tasas, así que van sin tramo.
  detraction('001', 'Azúcar', null),
  detraction('003', 'Alcohol etílico', null),
  detraction('004', 'Recursos hidrobiológicos', null),
  detraction('005', 'Maíz amarillo duro', null),
  detraction('006', 'Algodón', null),
  detraction('007', 'Caña de azúcar', null),
  detraction('008', 'Madera', null),
  detraction('009', 'Arena y piedra.', null),
  detraction('010', 'Residuos, subproductos, desechos, recortes y desperdicios', null),
  detraction('011', 'Bienes del inciso A) del Apéndice I de la Ley del IGV', null),
  detraction('013', 'Animales vivos', null),
  detraction('014', 'Carnes y despojos comestibles', null),
  detraction('015', 'Abonos, cueros y pieles de origen animal', null),
  detraction('016', 'Aceite de pescado', null),
  detraction('017', 'Harina, polvo y “pellets” de pescado, crustáceos, moluscos y demás invertebrados acuáticos', null),
  detraction('018', 'Embarcaciones pesqueras', null),
  detraction('023', 'Leche', null),
  detraction('029', 'Algodón en rama sin desmontar', null),
  detraction('031', 'Oro gravado con el IGV', null),
  detraction('032', 'Páprika y otros frutos de los géneros capsicum o pimienta', null),
  detraction('033', 'Espárragos', null),
  detraction('034', 'Minerales metálicos no auríferos', null),
  detraction('035', 'Bienes exonerados del IGV', null),
  detraction('036', 'Oro y demás minerales metálicos exonerados del IGV', null),
  detraction('039', 'Minerales no metálicos', null),
  detraction('040', 'Bien inmueble gravado con IGV', null),
];

/** SC-05: qué datos operativos pide el servicio al liquidarse. */
export const ADDITIONAL_DATA_PROFILES: readonly ServiceCatalogEntry[] = [
  entry('TRANSPORT', 'Transporte', true, 'Origen, destino y vehículo.'),
  entry('CUSTOMS', 'Despacho aduanero', true, 'Número de declaración y régimen.'),
  entry('STORAGE', 'Almacenaje', true, 'Días y ubicación.'),
  entry('TERMINAL', 'Terminal portuario', false, 'Desactivado: lo cubre el perfil de almacenaje.'),
];

