import { COUNTRY_REGIONS } from './regional-seed.ts';
import type { CountryRegion } from '@mdm/contracts';
import { localitySegment, type CodeScheme, type Source, type TradeLocationInfo } from '@mdm/contracts';
import type { GeoCodeRecord, GeoNameRecord, GeoPlaceRecord, GeoSeedData } from './geo-store.ts';
import { UBIGEO_INEI } from './ubigeo-inei.ts';

const LOADED_AT = '2024-03-01T14:00:00.000+00:00';
const ACTOR = 'carga-inicial';

function id(prefix: string, sequence: number): string {
  return `${prefix}-0000-4000-8000-${String(sequence).padStart(12, '0')}`;
}

const ISO: Source = {
  code: 'ISO',
  authority: 'International Organization for Standardization',
  licenseName: 'Uso interno',
  licenseUrl: null,
  attributionText: null,
  redistribution: 'InternalOnly',
  confirmedOn: null,
  evidenceRef: null,
  version: 1,
};
const INEI: Source = {
  code: 'INEI',
  authority: 'Instituto Nacional de Estadística e Informática',
  licenseName: 'Uso interno',
  licenseUrl: null,
  attributionText: null,
  redistribution: 'InternalOnly',
  confirmedOn: null,
  evidenceRef: null,
  version: 1,
};
const UNECE: Source = {
  code: 'UNECE',
  authority: 'United Nations Economic Commission for Europe',
  licenseName: 'Uso interno',
  licenseUrl: null,
  attributionText: null,
  redistribution: 'InternalOnly',
  confirmedOn: null,
  evidenceRef: null,
  version: 1,
};
const ORG: Source = {
  code: 'ORG',
  authority: 'Organización S.A.',
  licenseName: 'Dato propio',
  licenseUrl: null,
  attributionText: null,
  redistribution: 'Redistributable',
  confirmedOn: '2024-03-01',
  evidenceRef: 'registro-propio',
  version: 1,
};

const SCHEMES: readonly CodeScheme[] = [
  { code: 'ISO-3166-1-A2', name: 'ISO 3166-1 alfa-2', authority: ISO.authority, description: null, countryCode: null, appliesTo: ['Country'], valuePattern: '^[A-Z]{2}$', maxLength: 2, prefixRule: 'None', isCanonical: true, defaultSourceCode: 'ISO', isActive: true, codeCount: 1, version: 1 },
  { code: 'ISO-3166-1-A3', name: 'ISO 3166-1 alfa-3', authority: ISO.authority, description: null, countryCode: null, appliesTo: ['Country'], valuePattern: '^[A-Z]{3}$', maxLength: 3, prefixRule: 'None', isCanonical: false, defaultSourceCode: 'ISO', isActive: true, codeCount: 1, version: 1 },
  { code: 'ISO-3166-1-N', name: 'ISO 3166-1 numérico', authority: ISO.authority, description: null, countryCode: null, appliesTo: ['Country'], valuePattern: '^[0-9]{3}$', maxLength: 3, prefixRule: 'None', isCanonical: false, defaultSourceCode: 'ISO', isActive: true, codeCount: 1, version: 1 },
  { code: 'ISO-3166-2', name: 'ISO 3166-2', authority: ISO.authority, description: null, countryCode: null, appliesTo: ['AdministrativeDivision'], valuePattern: '^[A-Z]{2}-[A-Z0-9]{1,3}$', maxLength: 6, prefixRule: 'CountryAlpha2', isCanonical: true, defaultSourceCode: 'ISO', isActive: true, codeCount: 0, version: 1 },
  { code: 'UBIGEO-INEI', name: 'Ubigeo INEI', authority: INEI.authority, description: null, countryCode: 'PE', appliesTo: ['AdministrativeDivision'], valuePattern: '^[0-9]{2,6}$', maxLength: 6, prefixRule: 'ParentValue', isCanonical: true, defaultSourceCode: 'INEI', isActive: true, codeCount: 6, version: 1 },
  { code: 'UBIGEO-RENIEC', name: 'Ubigeo RENIEC', authority: 'Registro Nacional de Identificación y Estado Civil', description: null, countryCode: 'PE', appliesTo: ['AdministrativeDivision'], valuePattern: '^[0-9]{2}([0-9]{2}){0,2}$', maxLength: 6, prefixRule: 'ParentValue', isCanonical: false, defaultSourceCode: 'RENIEC', isActive: true, codeCount: 0, version: 1 },
  { code: 'UBIGEO-SUNAT', name: 'Ubigeo SUNAT', authority: 'Superintendencia Nacional de Aduanas y de Administración Tributaria', description: null, countryCode: 'PE', appliesTo: ['AdministrativeDivision'], valuePattern: '^[0-9]{6}$', maxLength: 6, prefixRule: 'None', isCanonical: false, defaultSourceCode: 'SUNAT', isActive: true, codeCount: 0, version: 1 },
  { code: 'UN-LOCODE', name: 'UN/LOCODE', authority: UNECE.authority, description: null, countryCode: null, appliesTo: ['TradeLocation'], valuePattern: '^[A-Z]{2}[A-Z2-9]{3}$', maxLength: 5, prefixRule: 'CountryAlpha2', isCanonical: true, defaultSourceCode: 'UNECE', isActive: true, codeCount: 1, version: 1 },
  { code: 'MDM-INTERNAL', name: 'Localidad sin código oficial (interno de MDM)', authority: 'Organización S.A.', description: null, countryCode: null, appliesTo: ['Locality'], valuePattern: '^[A-Z0-9]+(-[A-Z0-9]+)*$', maxLength: 35, prefixRule: 'None', isCanonical: true, defaultSourceCode: 'ORG', isActive: true, codeCount: 0, version: 1 },
  { code: 'ORG-SITE', name: 'Lugar propio Organización', authority: 'Organización S.A.', description: null, countryCode: null, appliesTo: ['TradeLocation'], valuePattern: '^[A-Z]{2}[A-Z2-9]{3}-[A-Z0-9]{1,10}$', maxLength: 16, prefixRule: 'ParentValue', isCanonical: true, defaultSourceCode: 'ORG', isActive: true, codeCount: 1, version: 1 },
];

function code(sequence: number, fields: { schemeCode: string; value: string; sourceCode: string; authority: string; canonical: boolean }): GeoCodeRecord {
  return {
    codeId: id('a1000000', sequence),
    schemeCode: fields.schemeCode,
    value: fields.value,
    authority: fields.authority,
    isCanonical: fields.canonical,
    validFrom: '2024-03-01',
    validTo: null,
    isCurrent: true,
    source: { code: fields.sourceCode, version: 'carga-inicial' },
    license: { redistribution: fields.sourceCode === 'ORG' ? 'Redistributable' : 'InternalOnly', attributionText: null },
  };
}

function name(sequence: number, value: string, languageCode: string, sourceCode: string): GeoNameRecord {
  return {
    nameId: id('a2000000', sequence),
    name: value,
    languageCode,
    kind: 'Official',
    isPreferred: true,
    validFrom: '2024-03-01',
    validTo: null,
    isCurrent: true,
    source: { code: sourceCode, version: 'carga-inicial' },
    license: { redistribution: sourceCode === 'ORG' ? 'Redistributable' : 'InternalOnly', attributionText: null },
  };
}

function place(
  sequence: number,
  fields: Pick<GeoPlaceRecord, 'type' | 'countryCode' | 'level' | 'levelLabel' | 'officialName' | 'canonicalCode' | 'parentId' | 'tradeLocation'>,
  codes: readonly GeoCodeRecord[],
): GeoPlaceRecord {
  return {
    id: id('90000000', sequence),
    ...fields,
    status: 'Active',
    statusHistory: [{ status: 'Active', validFrom: '1821-07-28', validTo: null }],
    validFrom: '1821-07-28',
    validTo: null,
    version: 1,
    names: [name(sequence, fields.officialName, 'es', codes[0]?.source.code ?? 'INEI')],
    codes: [...codes],
    geoReference: null,
    successions: [],
    license: { redistribution: codes.every((item) => item.license.redistribution !== 'InternalOnly') ? 'Redistributable' : 'InternalOnly', attributionText: null },
    createdAt: LOADED_AT,
    createdBy: ACTOR,
    updatedAt: null,
    updatedBy: null,
  };
}

/** Primera secuencia de los lugares del UBIGEO completo: por debajo quedan los lugares fijos de las pruebas. */
const UBIGEO_FIRST_SEQUENCE = 1000;

const UBIGEO_LEVEL: Readonly<Record<number, { readonly level: number; readonly label: string }>> = {
  2: { level: 1, label: 'Departamento' },
  4: { level: 2, label: 'Provincia' },
  6: { level: 3, label: 'Distrito' },
};

/**
 * El resto del UBIGEO del INEI (`ubigeo-inei.ts`) bajo Perú: cada código cuelga del de sus dígitos iniciales. Los
 * lugares ya sembrados (Lima, Lima, Miraflores y Callao) conservan su identificador.
 */
function ubigeoPlaces(peruId: string, existing: ReadonlyMap<string, string>): GeoPlaceRecord[] {
  const idByCode = new Map(existing);
  const places: GeoPlaceRecord[] = [];
  let sequence = UBIGEO_FIRST_SEQUENCE;
  for (const [value, officialName] of UBIGEO_INEI) {
    if (idByCode.has(value)) continue;
    sequence += 1;
    const { level, label } = UBIGEO_LEVEL[value.length] ?? { level: 3, label: 'Distrito' };
    const parentId = value.length === 2 ? peruId : idByCode.get(value.slice(0, value.length - 2));
    if (parentId === undefined) throw new Error(`UBIGEO ${value} sin padre`);
    const record = place(
      sequence,
      { type: 'AdministrativeDivision', countryCode: 'PE', level, levelLabel: label, officialName, canonicalCode: { schemeCode: 'UBIGEO-INEI', value }, parentId, tradeLocation: null },
      [code(sequence, { schemeCode: 'UBIGEO-INEI', value, sourceCode: 'INEI', authority: INEI.authority, canonical: true })],
    );
    idByCode.set(value, record.id);
    places.push(record);
  }
  return places;
}

/**
 * Un puerto UN/LOCODE de ejemplo (UX-MDM-005, P-CEX-05), con su código y su origen: los del Perú bajo el distrito de su
 * ubigeo; los del exterior, bajo su país (sin escalera declarada).
 */
interface PortSeed {
  readonly sequence: number;
  readonly unLocode: string;
  readonly name: string;
  /** Ubigeo INEI del distrito que lo contiene; nulo en los puertos del exterior, que cuelgan del país. */
  readonly ubigeo: string | null;
  readonly functions: TradeLocationInfo['functions'];
  readonly uneceStatus: NonNullable<TradeLocationInfo['uneceStatus']>;
  readonly iataCode: string | null;
  readonly origin: NonNullable<TradeLocationInfo['origin']>;
  readonly inactive?: boolean;
}

/**
 * Puertos de ejemplo del Perú para la pantalla «Puertos» sin backend. Los estados UNECE y las funciones son de
 * demostración, no la publicación vigente: cubren los casos de la pantalla (válido, solo frontera, en estudio, inactivo y
 * alta manual). Ninguno es `AA`, que las pruebas del mock reservan al Callao.
 */
export const PORT_SEEDS: readonly PortSeed[] = [
  { sequence: 801, unLocode: 'PEPAI', name: 'Paita', ubigeo: '200501', functions: ['SEAPORT', 'ROAD'], uneceStatus: 'AI', iataCode: null, origin: 'Unece' },
  { sequence: 802, unLocode: 'PEMRI', name: 'Matarani', ubigeo: '040704', functions: ['SEAPORT'], uneceStatus: 'RL', iataCode: null, origin: 'Unece' },
  { sequence: 803, unLocode: 'PEILQ', name: 'Ilo', ubigeo: '180301', functions: ['SEAPORT', 'ROAD', 'AIRPORT'], uneceStatus: 'AI', iataCode: 'ILQ', origin: 'Unece' },
  { sequence: 804, unLocode: 'PEAQP', name: 'Arequipa', ubigeo: '040101', functions: ['AIRPORT', 'ROAD', 'RAIL'], uneceStatus: 'AI', iataCode: 'AQP', origin: 'Unece' },
  { sequence: 805, unLocode: 'PEDES', name: 'Desaguadero', ubigeo: '210402', functions: ['BORDER_CROSSING'], uneceStatus: 'RL', iataCode: null, origin: 'Unece' },
  { sequence: 806, unLocode: 'PESVY', name: 'Salaverry', ubigeo: '130109', functions: ['SEAPORT'], uneceStatus: 'AI', iataCode: null, origin: 'Unece', inactive: true },
  { sequence: 807, unLocode: 'PECHY', name: 'Chancay', ubigeo: '150605', functions: ['SEAPORT', 'MULTIMODAL'], uneceStatus: 'RQ', iataCode: null, origin: 'Manual' },
  ...foreignPorts(),
];

/**
 * Principales puertos de los demás países del simulador (`OTHER_COUNTRIES`), con su código y nombre UN/LOCODE; funciones y
 * estados son de demostración, como los del Perú. Bolivia no tiene salida al mar y no lleva puerto.
 */
function foreignPorts(): PortSeed[] {
  const seaport: TradeLocationInfo['functions'] = ['SEAPORT'];
  const withAirport: TradeLocationInfo['functions'] = ['SEAPORT', 'RAIL', 'ROAD', 'AIRPORT'];
  const ports: ReadonlyArray<readonly [string, string, TradeLocationInfo['functions'], NonNullable<TradeLocationInfo['uneceStatus']>, string | null]> = [
    ['ARBUE', 'Buenos Aires', withAirport, 'AI', 'BUE'],
    ['ARROS', 'Rosario', seaport, 'AI', null],
    ['ARBHI', 'Bahía Blanca', seaport, 'RL', null],
    ['BRSSZ', 'Santos', ['SEAPORT', 'RAIL', 'ROAD'], 'AI', null],
    ['BRPNG', 'Paranaguá', seaport, 'AI', null],
    ['BRRIG', 'Rio Grande', seaport, 'RL', null],
    ['BRRIO', 'Rio de Janeiro', withAirport, 'AI', 'RIO'],
    ['CLVAP', 'Valparaíso', seaport, 'AI', null],
    ['CLSAI', 'San Antonio', seaport, 'AI', null],
    ['CLARI', 'Arica', ['SEAPORT', 'ROAD', 'AIRPORT'], 'AI', 'ARI'],
    ['CLIQQ', 'Iquique', ['SEAPORT', 'ROAD', 'AIRPORT'], 'AI', 'IQQ'],
    ['CNSHA', 'Shanghai', withAirport, 'AI', 'SHA'],
    ['CNNGB', 'Ningbo', seaport, 'AI', null],
    ['CNTAO', 'Qingdao', seaport, 'AI', null],
    ['CNYTN', 'Yantian', seaport, 'RL', null],
    ['COBUN', 'Buenaventura', seaport, 'AI', null],
    ['COCTG', 'Cartagena', ['SEAPORT', 'ROAD', 'AIRPORT'], 'AI', 'CTG'],
    ['COBAQ', 'Barranquilla', ['SEAPORT', 'ROAD', 'AIRPORT'], 'AI', 'BAQ'],
    ['ECGYE', 'Guayaquil', ['SEAPORT', 'ROAD', 'AIRPORT'], 'AI', 'GYE'],
    ['ECPSJ', 'Posorja', seaport, 'RL', null],
    ['ECMEC', 'Manta', seaport, 'AI', null],
    ['USLAX', 'Los Angeles', withAirport, 'AI', 'LAX'],
    ['USLGB', 'Long Beach', seaport, 'AI', null],
    ['USNYC', 'New York', withAirport, 'AI', 'NYC'],
    ['USHOU', 'Houston', withAirport, 'AI', 'HOU'],
    ['USMIA', 'Miami', withAirport, 'AI', 'MIA'],
  ];
  return ports.map(([unLocode, name, functions, uneceStatus, iataCode], index) => ({
    sequence: 810 + index,
    unLocode,
    name,
    ubigeo: null,
    functions,
    uneceStatus,
    iataCode,
    origin: 'Unece',
  }));
}

/** Los puertos de ejemplo: los del Perú bajo el distrito de su ubigeo; los del exterior, bajo su país. */
function tradePorts(divisions: readonly GeoPlaceRecord[], countries: readonly GeoPlaceRecord[]): GeoPlaceRecord[] {
  const byUbigeo = new Map(divisions.filter((item) => item.canonicalCode?.schemeCode === 'UBIGEO-INEI').map((item) => [item.canonicalCode?.value ?? '', item.id] as const));
  const byCountry = new Map(countries.map((item) => [item.countryCode, item.id] as const));
  return PORT_SEEDS.map((port) => {
    const countryCode = port.unLocode.slice(0, 2);
    const parentId = port.ubigeo === null ? byCountry.get(countryCode) : byUbigeo.get(port.ubigeo);
    if (parentId === undefined) throw new Error(`Puerto ${port.unLocode} sin lugar padre ${port.ubigeo ?? countryCode}`);
    const sourceCode = port.origin === 'Manual' ? 'ORG' : 'UNECE';
    const record = place(
      port.sequence,
      {
        type: 'TradeLocation',
        countryCode,
        level: null,
        levelLabel: null,
        officialName: port.name,
        canonicalCode: { schemeCode: 'UN-LOCODE', value: port.unLocode },
        parentId,
        tradeLocation: {
          unLocode: port.unLocode,
          siteCode: null,
          siteKind: null,
          functions: [...port.functions],
          uneceStatus: port.uneceStatus,
          uneceStatusDate: '2025-01-01',
          iataCode: port.iataCode,
          usableInTradeDocuments: false,
          siteCount: 0,
          origin: port.origin,
        },
      },
      [code(port.sequence, { schemeCode: 'UN-LOCODE', value: port.unLocode, sourceCode: 'UNECE', authority: UNECE.authority, canonical: true })],
    );
    const versioned = { ...record, codes: record.codes.map((item) => ({ ...item, source: { code: item.source.code, version: port.origin === 'Manual' ? null : 'UN/LOCODE 2024-2' } })) };
    if (port.origin === 'Manual') return { ...versioned, createdAt: '2026-10-15T15:00:00.000+00:00', createdBy: 'carmen.rios', names: versioned.names.map((item) => ({ ...item, source: { code: sourceCode, version: null } })) };
    if (port.inactive !== true) return versioned;
    return {
      ...versioned,
      status: 'Inactive',
      statusHistory: [
        { status: 'Active', validFrom: '1821-07-28', validTo: '2026-06-30' },
        { status: 'Inactive', validFrom: '2026-07-01', validTo: null },
      ],
      version: 2,
      updatedAt: '2026-07-01T15:00:00.000+00:00',
      updatedBy: 'carmen.rios',
    };
  });
}

/**
 * Localidades de ejemplo (API-MDM-003 0.14.0, D-1044): lugares sin código canónico bajo un distrito, con el segmento de su nombre.
 * `seed-demo` las repite en la base por PL-03 (`exportar-demo-simulador.mjs`, `localities`).
 */
export const LOCALITY_SEEDS: ReadonlyArray<{ readonly sequence: number; readonly name: string; readonly ubigeo: string }> = [
  { sequence: 8001, name: 'Punchauca', ubigeo: '150106' },
];

function localities(divisions: readonly GeoPlaceRecord[]): GeoPlaceRecord[] {
  const byUbigeo = new Map(divisions.flatMap((item) => (item.canonicalCode?.schemeCode === 'UBIGEO-INEI' ? [[item.canonicalCode.value, item] as const] : [])));
  return LOCALITY_SEEDS.map((seed) => {
    const parent = byUbigeo.get(seed.ubigeo);
    if (parent === undefined) throw new Error(`Localidad ${seed.name} sin su distrito ${seed.ubigeo}`);
    const record = place(seed.sequence, { type: 'Locality', countryCode: 'PE', level: null, levelLabel: null, officialName: seed.name, canonicalCode: null, parentId: parent.id, tradeLocation: null }, []);
    return {
      ...record,
      pathSegment: localitySegment(seed.name),
      names: [name(seed.sequence, seed.name, 'es', 'ORG')],
      license: { redistribution: 'Redistributable', attributionText: null },
    };
  });
}

function countAtLevel(places: readonly GeoPlaceRecord[], level: number): number {
  return places.filter((item) => item.type === 'AdministrativeDivision' && item.countryCode === 'PE' && item.level === level).length;
}

/** Países sin escalera declarada (dirección libre): los de las sedes y esquemas de ejemplo y algunos vecinos. */
const OTHER_COUNTRIES = [
  { alpha2: 'AR', alpha3: 'ARG', numeric: '032', name: 'Argentina', englishName: 'Argentina' },
  { alpha2: 'BO', alpha3: 'BOL', numeric: '068', name: 'Bolivia', englishName: 'Bolivia' },
  { alpha2: 'BR', alpha3: 'BRA', numeric: '076', name: 'Brasil', englishName: 'Brazil' },
  { alpha2: 'CL', alpha3: 'CHL', numeric: '152', name: 'Chile', englishName: 'Chile' },
  { alpha2: 'CN', alpha3: 'CHN', numeric: '156', name: 'China', englishName: 'China' },
  { alpha2: 'CO', alpha3: 'COL', numeric: '170', name: 'Colombia', englishName: 'Colombia' },
  { alpha2: 'EC', alpha3: 'ECU', numeric: '218', name: 'Ecuador', englishName: 'Ecuador' },
  { alpha2: 'US', alpha3: 'USA', numeric: '840', name: 'Estados Unidos', englishName: 'United States' },
].map((country, index) => ({ ...country, sequence: 9000 + index * 10, placeId: id('90000000', 9000 + index * 10) }));

function otherCountryPlaces(): readonly GeoPlaceRecord[] {
  return OTHER_COUNTRIES.map((country) =>
    place(
      country.sequence,
      { type: 'Country', countryCode: country.alpha2, level: 0, levelLabel: null, officialName: country.name, canonicalCode: { schemeCode: 'ISO-3166-1-A2', value: country.alpha2 }, parentId: null, tradeLocation: null },
      [
        code(country.sequence + 1, { schemeCode: 'ISO-3166-1-A2', value: country.alpha2, sourceCode: 'ISO', authority: ISO.authority, canonical: true }),
        code(country.sequence + 2, { schemeCode: 'ISO-3166-1-A3', value: country.alpha3, sourceCode: 'ISO', authority: ISO.authority, canonical: false }),
        code(country.sequence + 3, { schemeCode: 'ISO-3166-1-N', value: country.numeric, sourceCode: 'ISO', authority: ISO.authority, canonical: false }),
      ],
    ),
  );
}

function regionOf(countryCode: string): CountryRegion | null {
  const region = COUNTRY_REGIONS[countryCode];
  return region === undefined ? null : { ...region, version: 1, createdAt: LOADED_AT, createdBy: ACTOR, updatedAt: null, updatedBy: null };
}

export function createGeoSeed(): GeoSeedData {
  const peruId = id('90000000', 1);
  const limaDepartmentId = id('90000000', 2);
  const limaProvinceId = id('90000000', 3);
  const callaoId = id('90000000', 5);
  const portId = id('90000000', 6);
  const peruCodes = [
    code(1, { schemeCode: 'ISO-3166-1-A2', value: 'PE', sourceCode: 'ISO', authority: ISO.authority, canonical: true }),
    code(2, { schemeCode: 'ISO-3166-1-A3', value: 'PER', sourceCode: 'ISO', authority: ISO.authority, canonical: false }),
    code(3, { schemeCode: 'ISO-3166-1-N', value: '604', sourceCode: 'ISO', authority: ISO.authority, canonical: false }),
  ];
  const fixed = [
    place(1, { type: 'Country', countryCode: 'PE', level: 0, levelLabel: null, officialName: 'Perú', canonicalCode: { schemeCode: 'ISO-3166-1-A2', value: 'PE' }, parentId: null, tradeLocation: null }, peruCodes),
    place(2, { type: 'AdministrativeDivision', countryCode: 'PE', level: 1, levelLabel: 'Departamento', officialName: 'Lima', canonicalCode: { schemeCode: 'UBIGEO-INEI', value: '15' }, parentId: peruId, tradeLocation: null }, [code(4, { schemeCode: 'UBIGEO-INEI', value: '15', sourceCode: 'INEI', authority: INEI.authority, canonical: true })]),
    place(3, { type: 'AdministrativeDivision', countryCode: 'PE', level: 2, levelLabel: 'Provincia', officialName: 'Lima', canonicalCode: { schemeCode: 'UBIGEO-INEI', value: '1501' }, parentId: limaDepartmentId, tradeLocation: null }, [code(5, { schemeCode: 'UBIGEO-INEI', value: '1501', sourceCode: 'INEI', authority: INEI.authority, canonical: true })]),
    place(4, { type: 'AdministrativeDivision', countryCode: 'PE', level: 3, levelLabel: 'Distrito', officialName: 'Miraflores', canonicalCode: { schemeCode: 'UBIGEO-INEI', value: '150122' }, parentId: limaProvinceId, tradeLocation: null }, [code(6, { schemeCode: 'UBIGEO-INEI', value: '150122', sourceCode: 'INEI', authority: INEI.authority, canonical: true })]),
    place(5, { type: 'AdministrativeDivision', countryCode: 'PE', level: 1, levelLabel: 'Provincia Constitucional', officialName: 'Callao', canonicalCode: { schemeCode: 'UBIGEO-INEI', value: '07' }, parentId: peruId, tradeLocation: null }, [code(7, { schemeCode: 'UBIGEO-INEI', value: '07', sourceCode: 'INEI', authority: INEI.authority, canonical: true })]),
    place(6, {
      type: 'TradeLocation',
      countryCode: 'PE',
      level: null,
      levelLabel: null,
      officialName: 'Puerto del Callao',
      canonicalCode: { schemeCode: 'UN-LOCODE', value: 'PECLL' },
      parentId: callaoId,
      tradeLocation: { unLocode: 'PECLL', siteCode: null, siteKind: null, functions: ['SEAPORT'], uneceStatus: 'AA', uneceStatusDate: '2024-03-01', iataCode: null, usableInTradeDocuments: true, siteCount: 1, origin: 'Unece' },
    }, [code(8, { schemeCode: 'UN-LOCODE', value: 'PECLL', sourceCode: 'UNECE', authority: UNECE.authority, canonical: true })]),
    place(7, {
      type: 'TradeLocation',
      countryCode: 'PE',
      level: null,
      levelLabel: null,
      officialName: 'Terminal de demostración',
      canonicalCode: { schemeCode: 'ORG-SITE', value: 'PECLL-DT01' },
      parentId: portId,
      tradeLocation: { unLocode: null, siteCode: 'PECLL-DT01', siteKind: 'Terminal', functions: [], uneceStatus: null, uneceStatusDate: null, iataCode: null, usableInTradeDocuments: true, siteCount: 0, origin: 'Manual' },
    }, [code(9, { schemeCode: 'ORG-SITE', value: 'PECLL-DT01', sourceCode: 'ORG', authority: 'Organización S.A.', canonical: true })]),
  ];
  const seeded = new Map(fixed.filter((item) => item.canonicalCode?.schemeCode === 'UBIGEO-INEI').map((item) => [item.canonicalCode?.value ?? '', item.id] as const));
  const divisions = [...fixed, ...ubigeoPlaces(peruId, seeded)];
  const countries = otherCountryPlaces();
  const places = [...divisions, ...localities(divisions), ...tradePorts(divisions, countries), ...countries];
  const schema = {
    countryCode: 'PE',
    levels: [
      { order: 1, canonicalLabel: 'ADM1' as const, localLabel: 'Departamento', canonicalSchemeCode: 'UBIGEO-INEI', isAddressLevel: false, placeCount: countAtLevel(places, 1) },
      { order: 2, canonicalLabel: 'ADM2' as const, localLabel: 'Provincia', canonicalSchemeCode: 'UBIGEO-INEI', isAddressLevel: false, placeCount: countAtLevel(places, 2) },
      { order: 3, canonicalLabel: 'ADM3' as const, localLabel: 'Distrito', canonicalSchemeCode: 'UBIGEO-INEI', isAddressLevel: true, placeCount: countAtLevel(places, 3) },
    ],
    usesPostalCode: true,
    postalCodePattern: '^[0-9]{5}$',
    version: 1,
    createdAt: LOADED_AT,
    createdBy: ACTOR,
    updatedAt: null,
    updatedBy: null,
  };
  return {
    places,
    countries: [
      { alpha2: 'PE', alpha3: 'PER', numeric: '604', englishName: 'Peru', placeId: peruId, schema, region: regionOf('PE') },
      ...OTHER_COUNTRIES.map((country) => ({ alpha2: country.alpha2, alpha3: country.alpha3, numeric: country.numeric, englishName: country.englishName, placeId: country.placeId, schema: null, region: regionOf(country.alpha2) })),
    ],
    schemes: SCHEMES.map((scheme) => (scheme.code === 'UBIGEO-INEI' ? { ...scheme, codeCount: places.filter((item) => item.canonicalCode?.schemeCode === 'UBIGEO-INEI').length } : scheme)),
    sources: [
      ISO,
      INEI,
      { code: 'RENIEC', authority: 'Registro Nacional de Identificación y Estado Civil', licenseName: 'Uso interno', licenseUrl: null, attributionText: null, redistribution: 'InternalOnly', confirmedOn: null, evidenceRef: null, version: 1 },
      { code: 'SUNAT', authority: 'Superintendencia Nacional de Aduanas y de Administración Tributaria', licenseName: 'Uso interno', licenseUrl: null, attributionText: null, redistribution: 'InternalOnly', confirmedOn: null, evidenceRef: null, version: 1 },
      { code: 'SERPOST', authority: 'Servicios Postales del Perú', licenseName: 'Uso interno', licenseUrl: null, attributionText: null, redistribution: 'InternalOnly', confirmedOn: null, evidenceRef: null, version: 1 },
      UNECE,
      ORG,
    ],
    correspondences: [],
  };
}
