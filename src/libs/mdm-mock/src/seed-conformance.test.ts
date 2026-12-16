import {
  BUSINESS_UNIT_SYSTEMS_MAX,
  DANGEROUS_GOODS_DIVISION_CODE_PATTERN,
  GISIS_NUMBER_PATTERN,
  PORT_INSTITUTION_CODE_PATTERN,
  PORT_INSTITUTION_ROLE,
  checkExternalReference,
  isValidRuc,
  startsWithPort,
  type ExternalObjectKind,
} from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { findOverlappingRole } from './party-writes.ts';
import { MdmMockStore } from './store.ts';
import { isEligibleInstitution, portById } from './port-institution-writes.ts';
import { fixedClock } from './clock.ts';

/*
 * La SEMILLA del simulador cumple las mismas reglas de escritura que mdm-api (D-962): `seed-demo` la repite en la base por los
 * casos de uso de la aplicación, así que lo que aquí no pase, la API lo rechazaría y los dos modos dejarían de decir lo mismo.
 * Las escrituras del simulador ya aplican estas reglas; la semilla se carga sin pasar por ellas, por eso se comprueba aparte.
 */

const store = new MdmMockStore();
const parties = [...store.parties.values()];
const byId = new Map(parties.map((party) => [party.id, party] as const));
const systems = [...store.externalSystems.values()];
const codeOf = (id: string): string => byId.get(id)?.code ?? id;

describe('la semilla del simulador cumple las reglas de mdm-api', () => {
  it('cada relación tiene en cada extremo con regla un rol del tipo exigido que cubre su inicio (G-790)', () => {
    const broken = [...store.relationships.values()].flatMap((relationship) => {
      const kind = store.relationshipKinds.get(relationship.kindCode);
      const ends = [
        { party: byId.get(relationship.fromPartyId), required: kind?.fromRoleTypeCodes ?? [] },
        { party: byId.get(relationship.toPartyId), required: kind?.toRoleTypeCodes ?? [] },
      ];
      const covered = ends.every(
        ({ party, required }) =>
          required.length === 0 ||
          party?.roles.some(
            (role) => required.includes(role.roleTypeCode) && role.validFrom <= relationship.validFrom && (role.validTo === null || role.validTo >= relationship.validFrom),
          ) === true,
      );
      return covered ? [] : [`${codeOf(relationship.fromPartyId)} ${relationship.kindCode} ${codeOf(relationship.toPartyId)} ${relationship.validFrom}`];
    });
    expect(broken).toEqual([]);
  });

  it('ningún servicio usa un perfil de datos adicionales inactivo: el alta de mdm-api lo rechaza (service.additional_data_profile_inactive)', () => {
    const inactive = [...store.services.values()].filter((service) => {
      const profile = service.additionalDataProfileCode;
      return profile !== null && store.additionalDataProfiles.get(profile)?.isActive !== true;
    });
    expect(inactive.map((service) => service.code)).toEqual([]);
  });

  it('cada referencia externa casa con el catálogo de sistemas y se aplica a su objeto (X-02, S-23)', () => {
    const check = (reference: { systemCode: string; systemInstance: string | null; externalObjectType: string }, target: ExternalObjectKind) =>
      checkExternalReference(systems, reference.systemCode, reference.systemInstance, { code: reference.externalObjectType, target });
    const parties = [...store.externalReferences.values()].flatMap((reference) => {
      const problem = check(reference, reference.mdmObjectType);
      return problem === null ? [] : [`${reference.systemCode}/${reference.systemInstance}/${reference.externalObjectType}: ${problem}`];
    });
    const services = [...store.serviceReferences.values()].flatMap((reference) => {
      const problem = check(reference, 'SERVICE');
      return problem === null ? [] : [`${reference.systemCode}/${reference.systemInstance}/${reference.externalObjectType}: ${problem}`];
    });
    expect([...parties, ...services]).toEqual([]);
  });

  it('ninguna organización tiene roles del mismo tipo que se solapan ni está fusionada (G-537)', () => {
    const overlapping = parties.flatMap((party) => party.roles.filter((role, index) => findOverlappingRole(party.roles.slice(0, index), role)).map((role) => `${party.code}/${role.roleTypeCode}`));
    expect(overlapping).toEqual([]);
    expect(parties.filter((party) => party.status === 'Merged').map((party) => party.code)).toEqual([]);
  });

  it('cada asignación de unidad de negocio cumple INV-PTY-27 a INV-PTY-33 (PROP-MDM-006 §3.7)', () => {
    const assignments = [...store.businessUnitAssignments.values()];
    expect(assignments.length).toBeGreaterThan(0);
    const broken = assignments.flatMap((assignment) => {
      const party = byId.get(assignment.partyId);
      const role = party?.roles.find((item) => item.roleId === assignment.partyRoleId);
      const label = `${codeOf(assignment.partyId)}/${assignment.businessUnitCode}`;
      const issues: string[] = [];
      // INV-PTY-27: el rol es de la misma Party y de un tipo que admite unidades; uno terminado ya las habría terminado (INV-PTY-30).
      if (role === undefined || store.roleTypes.get(role.roleTypeCode)?.allowsBusinessUnits !== true) issues.push('rol habilitante');
      if (role?.status === 'Terminated' && assignment.status !== 'Ended') issues.push('rol terminado sin cascada');
      // INV-PTY-29: dentro de la vigencia del rol.
      if (role !== undefined && (assignment.validFrom < role.validFrom || (role.validTo !== null && (assignment.validTo === null || assignment.validTo > role.validTo)))) issues.push('fuera del rol');
      // INV-PTY-31: unidad del catálogo; sistemas de la suite o del grupo, con su instancia; uno en uso como mucho una vez.
      if (!store.businessUnits.has(assignment.businessUnitCode)) issues.push('unidad');
      const inUse = assignment.systems.filter((system) => system.status === 'InUse');
      if (inUse.length > BUSINESS_UNIT_SYSTEMS_MAX || new Set(inUse.map((system) => system.systemCode)).size !== inUse.length) issues.push('sistemas en uso');
      for (const system of assignment.systems) {
        const catalog = store.externalSystems.get(system.systemCode);
        if (catalog === undefined || catalog.origin === 'CUSTOMER') issues.push(`sistema ${system.systemCode}`);
        if (system.systemInstanceCode !== null && catalog?.instances.some((instance) => instance.code === system.systemInstanceCode) !== true) issues.push(`instancia ${system.systemCode}`);
        // INV-PTY-33 y la baja: alta dentro de la vigencia; `removedOn` ≥ `addedOn` y solo con `Removed`.
        if (system.addedOn < assignment.validFrom || (assignment.validTo !== null && system.addedOn > assignment.validTo && system.removedOn !== system.addedOn)) issues.push(`fecha ${system.systemCode}`);
        if ((system.status === 'Removed') !== (system.removedOn !== null) || (system.removedOn !== null && system.removedOn < system.addedOn)) issues.push(`baja ${system.systemCode}`);
        if (assignment.status === 'Ended' && system.status === 'InUse') issues.push(`en uso tras el fin ${system.systemCode}`);
      }
      // INV-PTY-32: `Ended` con su «hasta», quién y cuándo.
      const closed = assignment.status === 'Ended' ? assignment.validTo !== null && assignment.endedAt !== null && assignment.endedBy !== null : assignment.endedAt === null && assignment.endedBy === null;
      if (!closed) issues.push('cierre');
      return issues.map((issue) => `${label}: ${issue}`);
    });
    expect(broken).toEqual([]);
  });

  it('las asignaciones de una misma empresa y unidad no se solapan (INV-PTY-28)', () => {
    const assignments = [...store.businessUnitAssignments.values()];
    const overlapping = assignments.flatMap((a, index) =>
      assignments
        .slice(index + 1)
        .filter((b) => a.partyId === b.partyId && a.businessUnitCode === b.businessUnitCode)
        .filter((b) => a.validFrom === b.validFrom || ((a.validTo === null || b.validFrom <= a.validTo) && (b.validTo === null || a.validFrom <= b.validTo)))
        .map(() => `${codeOf(a.partyId)}/${a.businessUnitCode}`),
    );
    expect(overlapping).toEqual([]);
  });

  it('solo ORG, ORG TRANSPORTES y UNILOG son empresas del grupo, y las relaciones de grupo solo las unen a ellas (D-962)', () => {
    const group = ['ORG', 'ORG-TRANSPORTES', 'UNILOG'];
    expect(parties.filter((party) => party.roles.some((role) => role.roleTypeCode === 'INTERNAL_COMPANY')).map((party) => party.code).toSorted()).toEqual(group);
    const groupLinks = [...store.relationships.values()].filter((item) => item.kindCode === 'PARENT_OF' || item.kindCode === 'GROUP_MEMBER_OF');
    expect(groupLinks.map((item) => `${codeOf(item.fromPartyId)} ${item.kindCode} ${codeOf(item.toPartyId)}`).toSorted()).toEqual([
      'ORG PARENT_OF ORG-TRANSPORTES',
      'ORG PARENT_OF UNILOG',
      'ORG-TRANSPORTES GROUP_MEMBER_OF ORG',
      'UNILOG GROUP_MEMBER_OF ORG',
    ]);
    expect(new Set([...store.businessUnitAssignments.values()].map((item) => codeOf(item.partyId)))).toEqual(new Set(group));
    // Cada inquilino de la suite, vinculado a su empresa del grupo (D-078).
    expect([...store.tenants.values()].map((tenant) => [tenant.code, tenant.partyId === null ? null : codeOf(tenant.partyId)])).toEqual([
      ['ORG', 'ORG'],
      ['ORG_TRANSPORTES', 'ORG-TRANSPORTES'],
      ['UNILOG', 'UNILOG'],
    ]);
  });

  it('el RUC inventado de las empresas de demostración es válido y no repite el de otra organización (G-269)', () => {
    const rucs = parties.flatMap((party) => party.identifiers.filter((item) => item.schemeCode === 'PE-RUC').map((item) => item.value));
    expect(new Set(rucs).size).toBe(rucs.length);
    for (const code of ['ORG-TRANSPORTES', 'UNILOG']) {
      const party = parties.find((item) => item.code === code);
      expect(party?.tradeName).toMatch(/\(demostración\)$/);
      expect(party?.identifiers.map((item) => item.value).every((value) => isValidRuc(value) && value.startsWith('2099'))).toBe(true);
    }
  });

  it('las asociaciones puerto ↔ institución cumplen INV-PI-01 a INV-PI-08 y las instituciones, su RUC (PROP-MDM-008 §7)', () => {
    const context = { store, clock: fixedClock('2026-11-10'), actor: 'prueba', scope: null };
    const associations = [...store.portInstitutions.values()];
    expect(associations).toHaveLength(19);
    const broken = associations.flatMap((item) => {
      const port = portById(context, item.portPlaceId);
      const party = byId.get(item.institutionPartyId);
      const issues: string[] = [];
      if (port?.isPort !== true || port.unLocode !== item.portUnLocodeAtAssociation) issues.push('puerto');
      if (party?.type !== 'ORGANIZATION' || party.code !== item.institutionCode) issues.push('institución');
      if (!PORT_INSTITUTION_CODE_PATTERN.test(item.code) || !startsWithPort(item.code, item.portUnLocodeAtAssociation)) issues.push('código');
      if (item.gisisNumber !== null && (!GISIS_NUMBER_PATTERN.test(item.gisisNumber) || !startsWithPort(item.gisisNumber, item.portUnLocodeAtAssociation))) issues.push('GISIS');
      // Una activa se pudo asociar: el puerto activo y la institución elegible hoy.
      if (item.isActive && (port?.isActive !== true || party === undefined || !isEligibleInstitution(party, context.clock.today()))) issues.push('elegibilidad');
      return issues.map((issue) => `${item.code}: ${issue}`);
    });
    expect(broken).toEqual([]);
    const pairs = new Set(associations.map((item) => `${item.portPlaceId}|${item.institutionPartyId}`));
    expect(pairs.size).toBe(associations.length);
    const gisis = associations.filter((item) => item.isActive && item.gisisNumber !== null).map((item) => item.gisisNumber);
    expect(new Set(gisis).size).toBe(gisis.length);
    const institutions = parties.filter((party) => party.roles.some((role) => role.roleTypeCode === PORT_INSTITUTION_ROLE));
    // Las cinco de §7, las cuatro del exterior y, sin asociaciones, las dos públicas de `seed.ts` y TERMINAL-MOLLENDO con el rol
    // futuro (D-985).
    expect(institutions.map((party) => party.code).toSorted()).toEqual([
      'ADMINISTRACION-PUERTOS', 'APM', 'AUTORIDAD-PORTUARIA', 'DPWORLD', 'OPANDINA', 'TERMINAL-MOLLENDO', 'TGPACIFICO', 'TMGUAYAS', 'TPE', 'TPNORTE', 'TPPISCO', 'TPSANANTONIO',
    ]);
    const rucs = institutions.flatMap((party) => party.identifiers.filter((identifier) => identifier.schemeCode === 'PE-RUC'));
    expect(rucs.every((identifier) => isValidRuc(identifier.value))).toBe(true);
    // Las ficticias, en el tramo 2099… (RUC) y 999… (RUT); TPPISCO con el rol terminado y sin asociaciones.
    const fictitious = ['OPANDINA', 'TPPISCO', 'TGPACIFICO', 'TPSANANTONIO', 'TPNORTE', 'TMGUAYAS'];
    expect(institutions.filter((party) => fictitious.includes(party.code)).flatMap((party) => party.identifiers).every((identifier) => /^(2099|999|09999)/.test(identifier.value))).toBe(true);
    // Combinaciones: una institución en varios países, un puerto del exterior con dos instituciones y una asociación inactiva fuera.
    const countriesOf = (code: string) => new Set(associations.filter((item) => item.institutionCode === code).map((item) => item.portUnLocodeAtAssociation.slice(0, 2)));
    expect([...countriesOf('TGPACIFICO')].toSorted()).toEqual(['AR', 'BR', 'CL', 'CN', 'CO', 'EC', 'PE', 'US']);
    expect(associations.filter((item) => item.portUnLocodeAtAssociation === 'CLSAI')).toHaveLength(2);
    expect(associations.filter((item) => !item.isActive && !item.portUnLocodeAtAssociation.startsWith('PE')).map((item) => item.code)).toEqual(['CLIQQ-TPNORTE']);
    const pisco = institutions.find((party) => party.code === 'TPPISCO');
    expect(pisco?.roles).toEqual([expect.objectContaining({ roleTypeCode: PORT_INSTITUTION_ROLE, status: 'Terminated', validTo: '2025-12-31' })]);
    expect(associations.some((item) => item.institutionPartyId === pisco?.id)).toBe(false);
  });

  it('un puerto de alta manual no lleva BORDER_CROSSING: solo lo trae la publicación de UNECE', () => {
    const manual = [...store.geoPlaces.values()].filter((place) => place.tradeLocation?.origin === 'Manual' && place.tradeLocation.functions.includes('BORDER_CROSSING'));
    expect(manual.map((place) => place.canonicalCode?.value)).toEqual([]);
  });

  it('entidades portuarias (D-985): son PORT_INSTITUTION; no queda el rol PORT_ENTITY y ningún operador tiene dos versiones', () => {
    expect(store.roleTypes.has('PORT_ENTITY')).toBe(false);
    expect(parties.filter((party) => party.roles.some((role) => role.roleTypeCode === 'PORT_ENTITY')).map((party) => party.code)).toEqual([]);
    const institutions = parties.filter((party) => party.roles.some((role) => role.roleTypeCode === PORT_INSTITUTION_ROLE));
    const names = institutions.map((party) => party.legalName.toLocaleUpperCase('es'));
    expect(new Set(names).size).toBe(names.length);
    // TERMINAL-MOLLENDO conserva su PORT_TERMINAL (tipo desactivado) y pasa al rol nuevo en diciembre.
    expect(parties.find((party) => party.code === 'TERMINAL-MOLLENDO')?.roles.map((role) => [role.roleTypeCode, role.validFrom])).toEqual(
      expect.arrayContaining([
        ['PORT_TERMINAL', '2024-06-15'],
        [PORT_INSTITUTION_ROLE, '2026-12-01'],
      ]),
    );
  });

  it('lugares de llenado: los IMO admitidos van con la marca, existen en el catálogo y no se repiten (API-MDM-002 §5.10)', () => {
    const sites = [...store.fillingSites.values()];
    expect(sites.filter((site) => !site.acceptsDangerousGoods && site.acceptedDangerousGoodsCodes.length > 0).map((site) => site.code)).toEqual([]);
    const unknown = sites.flatMap((site) => site.acceptedDangerousGoodsCodes.filter((code) => !store.dangerousGoodsDivisions.has(code)));
    expect(unknown).toEqual([]);
    expect(sites.filter((site) => new Set(site.acceptedDangerousGoodsCodes).size !== site.acceptedDangerousGoodsCodes.length).map((site) => site.code)).toEqual([]);
  });

  it('clases IMO: todo IMO activo tiene su categoría activa y cada IMO tiene la forma de su categoría (API-MDM-005 §3.8)', () => {
    const classes = store.dangerousGoodsClasses;
    const divisions = [...store.dangerousGoodsDivisions.values()];
    expect(divisions.filter((item) => item.status === 'Active' && classes.get(item.classCode)?.status !== 'Active').map((item) => item.code)).toEqual([]);
    const misshapen = divisions.filter((item) => {
      const owner = classes.get(item.classCode);
      return !DANGEROUS_GOODS_DIVISION_CODE_PATTERN.test(item.code) || owner === undefined || !item.code.startsWith(item.classCode) || owner.hasDivisions !== item.code.includes('.');
    });
    expect(misshapen.map((item) => item.code)).toEqual([]);
    // Lo validado lo validó alguien, y lo desactivado tras validar conserva quién lo validó.
    const all = [...classes.values(), ...divisions];
    expect(all.filter((item) => item.status === 'Active' && (item.firstActivatedAt === null || item.firstActivatedBy === null)).map((item) => item.code)).toEqual([]);
    expect(all.filter((item) => item.deactivationReason !== null && item.status !== 'Inactive').map((item) => item.code)).toEqual([]);
  });
});
