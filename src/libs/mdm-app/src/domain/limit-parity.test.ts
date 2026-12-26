import {
  EXTERNAL_SYSTEM_DESCRIPTION_MAX,
  EXTERNAL_SYSTEM_NAME_MAX,
  IDENTIFIER_SCHEME_AUTHORITY_MAX,
  IDENTIFIER_SCHEME_EXAMPLE_MAX,
  IDENTIFIER_SCHEME_HINT_MAX,
  IDENTIFIER_SCHEME_NAME_MAX,
  IDENTIFIER_SCHEME_PATTERN_MAX,
  IDENTIFIER_VALUE_MAX,
  PORT_INSTITUTION_CODE_MAX,
  PORT_INSTITUTION_DESCRIPTION_MAX,
  PORT_INSTITUTION_IMPORT_MAX_BYTES,
  PORT_INSTITUTION_IMPORT_MAX_ROWS,
  PORT_INSTITUTION_SUFFIX_MAX,
  ROLE_TYPE_DESCRIPTION_MAX,
  ROLE_TYPE_NAME_MAX,
  isValidRuc,
} from '@mdm/contracts';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ESTABLISHMENT_LIMITS, emptyEstablishmentDraft, establishmentRulesFor, validateEstablishmentDraft } from './establishment-form.ts';
import { EXTERNAL_KEY_MAX } from './reference-form.ts';
import { CODE_MAX, NAME_MAX } from './organization-form.ts';

/**
 * G-776: límites y reglas duplicados en tres capas (dominio C#, contratos/web y simulador). No se reescribe nada:
 * esta prueba lee las constantes del dominio C# y exige que la web y los contratos digan lo mismo. Si alguien cambia
 * un límite en una sola capa, falla aquí y nombra cuál. La API es la fuente; la web y el simulador la siguen.
 */
const DOMAIN = resolve(import.meta.dirname, '../../../../apps/mdm-api/Organización.Mdm.Api.Domain');
const APPLICATION = resolve(import.meta.dirname, '../../../../apps/mdm-api/Organización.Mdm.Api.Application');

/**
 * G-651: el `mdm-api` de este satélite aún es el modelo anterior y no tiene este dominio C#. Mientras no se porte, la
 * paridad no se puede comprobar aquí y estas pruebas se omiten (no se dan por buenas).
 */
const API_PRESENT = existsSync(DOMAIN);

function source(root: string, file: string): string {
  // El cuerpo de un `describe.skipIf` se evalúa igual al recolectar: sin la API no hay nada que leer.
  return API_PRESENT ? readFileSync(resolve(root, file), 'utf8') : '';
}

/** Valor de `public const int <name> = N;` dentro del cuerpo de `class <owner>` (o de su primera aparición si no hay dueño). */
function constantOf(text: string, owner: string, name: string): number {
  if (!API_PRESENT) return Number.NaN;
  const start = text.search(new RegExp(`(class|record|struct) ${owner}\\b`));
  expect(start, `no se encontró ${owner}`).toBeGreaterThanOrEqual(0);
  const match = new RegExp(`public const int ${name} = (\\d+);`).exec(text.slice(start));
  expect(match, `no se encontró ${owner}.${name}`).not.toBeNull();
  return Number(match?.[1]);
}

describe.skipIf(!API_PRESENT)('paridad de límites: dominio C# contra contratos y web (G-776)', () => {
  const name = constantOf(source(DOMAIN, 'Kernel/ValueObjects/Name.cs'), 'Name', 'MaxLength');
  const code = constantOf(source(DOMAIN, 'Kernel/ValueObjects/Code.cs'), 'Code', 'MaxLength');
  const description = constantOf(source(DOMAIN, 'Kernel/ValueObjects/Description.cs'), 'Description', 'MaxLength');
  const catalogs = source(DOMAIN, 'Parties/ValueObjects/IdentifierSchemeValues.cs');
  const links = source(DOMAIN, 'Links/ValueObjects/LinkValueObjects.cs');
  const scheme = source(DOMAIN, 'Parties/IdentifierSchemes/IdentifierScheme.cs');

  const pairs: ReadonlyArray<readonly [string, number, number]> = [
    ['Name.MaxLength = NAME_MAX (nombre de socio de negocio)', name, NAME_MAX],
    ['Name.MaxLength = ROLE_TYPE_NAME_MAX', name, ROLE_TYPE_NAME_MAX],
    ['Name.MaxLength = EXTERNAL_SYSTEM_NAME_MAX', name, EXTERNAL_SYSTEM_NAME_MAX],
    ['Name.MaxLength = IDENTIFIER_SCHEME_NAME_MAX', name, IDENTIFIER_SCHEME_NAME_MAX],
    ['IssuingAuthority = IDENTIFIER_SCHEME_AUTHORITY_MAX', name, IDENTIFIER_SCHEME_AUTHORITY_MAX],
    ['FormatHint = IDENTIFIER_SCHEME_HINT_MAX', name, IDENTIFIER_SCHEME_HINT_MAX],
    ['Code.MaxLength = CODE_MAX (código de socio de negocio)', code, CODE_MAX],
    ['Description.MaxLength = ROLE_TYPE_DESCRIPTION_MAX', description, ROLE_TYPE_DESCRIPTION_MAX],
    ['Description.MaxLength = EXTERNAL_SYSTEM_DESCRIPTION_MAX', description, EXTERNAL_SYSTEM_DESCRIPTION_MAX],
    ['ExternalObjectKey.KeyMaxLength = EXTERNAL_KEY_MAX', constantOf(links, 'ExternalObjectKey', 'KeyMaxLength'), EXTERNAL_KEY_MAX],
    ['IdentifierPattern.MaxLength = IDENTIFIER_SCHEME_PATTERN_MAX', constantOf(catalogs, 'IdentifierPattern', 'MaxLength'), IDENTIFIER_SCHEME_PATTERN_MAX],
    ['IdentifierExample.MaxLength = IDENTIFIER_SCHEME_EXAMPLE_MAX', constantOf(catalogs, 'IdentifierExample', 'MaxLength'), IDENTIFIER_SCHEME_EXAMPLE_MAX],
    ['IdentifierSchemeRule.MaximumLength = IDENTIFIER_VALUE_MAX', constantOf(scheme, 'IdentifierSchemeRule', 'MaximumLength'), IDENTIFIER_VALUE_MAX],
  ];

  it.each(pairs)('%s', (_label, domain, web) => {
    expect(web).toBe(domain);
  });

  it('la longitud de Name y de Description es la que declara el contrato', () => {
    expect([name, code, description]).toEqual([200, 100, 500]);
  });
});

describe.skipIf(!API_PRESENT)('paridad de reglas: dominio C# contra contratos y web (G-776)', () => {
  it('el dígito verificador del RUC usa los mismos pesos y la misma regla que Ruc.cs', () => {
    const ruc = source(DOMAIN, 'Parties/IdentifierSchemes/Ruc.cs');
    const weights = /Weights = \[([\d, ]+)\]/.exec(ruc)?.[1]?.split(',').map((item) => Number(item.trim()));
    expect(weights).toEqual([5, 4, 3, 2, 7, 6, 5, 4, 3, 2]);
    expect(ruc).toContain('10 => 0');
    expect(ruc).toContain('11 => 1');

    const reference = (value: string): boolean => {
      const sum = (weights ?? []).reduce((total, weight, index) => total + weight * Number(value[index]), 0);
      const digit = 11 - (sum % 11);
      const expected = digit === 10 ? 0 : digit === 11 ? 1 : digit;
      return Number(value[10]) === expected;
    };
    for (const value of ['20100412447', '20601234565', '20512345671', '20100412448', '20100412440', '10000000000', '20999999999']) {
      expect(isValidRuc(value), value).toBe(reference(value));
    }
  });

  it('el código de establecimiento de SUNAT son cuatro dígitos en la API y en el formulario', () => {
    const commands = source(APPLICATION, 'Parties/Commands/EstablishmentCommands.cs');
    expect(commands).toContain('v.Length == 4 && v.All(char.IsAsciiDigit)');
    const rules = establishmentRulesFor([], null, { countryHasLadder: false, requiredFields: [] });
    for (const [value, valid] of [['0001', true], ['001', false], ['00012', false], ['00a1', false]] as const) {
      const issues = validateEstablishmentDraft({ ...emptyEstablishmentDraft(), taxEstablishmentCode: value }, rules);
      expect('taxEstablishmentCode' in issues, value).toBe(!valid);
    }
  });

  it('las longitudes de la dirección y del nombre del establecimiento son las del validador de la API', () => {
    const commands = source(APPLICATION, 'Parties/Commands/EstablishmentCommands.cs');
    const declared = (field: string): number => {
      const match = new RegExp(`a\\.${field}\\)\\.MustBe(?:Optional)?Text\\((\\d+),`).exec(commands);
      expect(match, field).not.toBeNull();
      return Number(match?.[1]);
    };
    expect({
      line1: ESTABLISHMENT_LIMITS.line1,
      line2: ESTABLISHMENT_LIMITS.line2,
      postalCode: ESTABLISHMENT_LIMITS.postalCode,
      reference: ESTABLISHMENT_LIMITS.reference,
      region: ESTABLISHMENT_LIMITS.region,
      city: ESTABLISHMENT_LIMITS.city,
    }).toEqual({
      line1: declared('Line1'),
      line2: declared('Line2'),
      postalCode: declared('PostalCode'),
      reference: declared('Reference'),
      region: declared('Department'),
      city: declared('District'),
    });
    expect(ESTABLISHMENT_LIMITS.name).toBe(200);
  });
});

describe.skipIf(!API_PRESENT)('paridad de límites de puertos e instituciones: dominio C# contra contratos (PROP-MDM-008)', () => {
  const parts = source(DOMAIN, 'Logistics/ValueObjects/PortInstitutionCode.cs') +
    source(DOMAIN, 'Logistics/ValueObjects/PortInstitutionDescription.cs');
  const importer = source(APPLICATION, 'Logistics/PortInstitutionImport.cs');

  const pairs: ReadonlyArray<readonly [string, number, number]> = [
    ['PortInstitutionCode.MaxLength = PORT_INSTITUTION_CODE_MAX', constantOf(parts, 'PortInstitutionCode', 'MaxLength'), PORT_INSTITUTION_CODE_MAX],
    ['PortInstitutionCode.SuffixMaxLength = PORT_INSTITUTION_SUFFIX_MAX', constantOf(parts, 'PortInstitutionCode', 'SuffixMaxLength'), PORT_INSTITUTION_SUFFIX_MAX],
    ['PortInstitutionDescription.MaxLength = PORT_INSTITUTION_DESCRIPTION_MAX', constantOf(parts, 'PortInstitutionDescription', 'MaxLength'), PORT_INSTITUTION_DESCRIPTION_MAX],
    ['ImportPortInstitutionsCommand.MaxRows = PORT_INSTITUTION_IMPORT_MAX_ROWS', constantOf(importer, 'ImportPortInstitutionsCommand', 'MaxRows'), PORT_INSTITUTION_IMPORT_MAX_ROWS],
  ];

  it.each(pairs)('%s', (_label, domain, web) => {
    expect(web).toBe(domain);
  });

  it('el tope de la carga masiva es 1 MiB en las dos capas', () => {
    expect(importer).toMatch(/public const int MaxBytes = 1024 \* 1024;/);
    expect(PORT_INSTITUTION_IMPORT_MAX_BYTES).toBe(1024 * 1024);
  });
});
