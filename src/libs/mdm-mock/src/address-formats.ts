import type { Address, AddressField, AddressFormat } from '@mdm/contracts';
import type { MockContext } from './context.ts';
import { notFound } from './errors.ts';

/*
 * Formato de dirección por país (CO-08, D14 de ADR-MDM-002): los mismos datos que carga mdm-api en su migración `DireccionNeutral`.
 * El de Chile no está: aquí Chile aún no declaró sus niveles, y sin ellos la comuna no se puede elegir.
 */

type Format = Omit<AddressFormat, 'countryCode'>;

const GENERIC: Format = {
  isGeneric: true,
  lineOrder: [['line1'], ['line2'], ['locality'], ['administrativeArea'], ['postalCode']],
  requiredFields: ['line1'],
  labels: { line1: 'Dirección', line2: 'Complemento', locality: 'Ciudad', administrativeArea: 'Región', postalCode: 'Código postal' },
  version: 0,
};

const DECLARED: Readonly<Record<string, Format>> = {
  PE: {
    isGeneric: false,
    lineOrder: [['line1'], ['line2'], ['locality', 'postalCode'], ['administrativeArea']],
    requiredFields: ['line1', 'locality'],
    labels: { ...GENERIC.labels, locality: 'Distrito', administrativeArea: 'Provincia y departamento' },
    version: 1,
  },
};

const formatOf = (countryCode: string): Format => DECLARED[countryCode] ?? GENERIC;

export function getAddressFormat(context: MockContext, countryCode: string): AddressFormat {
  if (!context.store.geoCountries.has(countryCode)) return notFound();
  return { countryCode, ...formatOf(countryCode) };
}

/** La dirección escrita como en su país; lo que falta no deja huecos. */
export function formattedLines(address: Pick<Address, 'line1' | 'line2' | 'department' | 'province' | 'district' | 'postalCode' | 'countryCode'>): readonly string[] {
  const areas = [address.province, address.department].filter((part) => part !== null);
  const values: Readonly<Record<AddressField, string | null>> = {
    line1: address.line1,
    line2: address.line2,
    locality: address.district,
    administrativeArea: areas.join(', '),
    postalCode: address.postalCode,
  };
  return formatOf(address.countryCode)
    .lineOrder.map((line) => line.flatMap((field) => values[field] ?? []).join(' ').trim())
    .filter((line) => line !== '');
}
