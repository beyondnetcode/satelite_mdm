import type { MdmMockStore, PartyContactRecord } from './store.ts';

/*
 * CONTACTOS DE EJEMPLO (P-26, 0.20.0): FICTICIOS. Los nombres no son de personas reales, los correos son del dominio
 * reservado `ejemplo.pe` y los teléfonos, números de prueba. Un contacto es dato personal (Ley 29733, ADR-0294): nunca se
 * siembran datos reales, ni aquí ni en ningún entorno.
 */

const AUDIT = { createdAt: '2026-11-04T14:00:00.000+00:00', createdBy: 'carga-inicial', updatedAt: null, updatedBy: null } as const;

type ContactSpec = Omit<PartyContactRecord, 'id' | 'partyId' | keyof typeof AUDIT | 'deactivatedAt' | 'deactivatedBy' | 'deactivationReason' | 'status' | 'validTo'> &
  Partial<Pick<PartyContactRecord, 'status' | 'validTo' | 'deactivatedAt' | 'deactivatedBy' | 'deactivationReason'>>;

/** Por código de organización de la semilla. `establishment` es el código de la sede, que se resuelve a su id. */
const SPECS: Readonly<Record<string, ReadonlyArray<ContactSpec & { readonly establishment?: string }>>> = {
  ORG: [
    {
      contactTypeCode: 'COMMERCIAL',
      fullName: 'Lucía Ejemplo Ramos',
      jobTitle: 'Jefa comercial',
      email: 'comercial@ejemplo.pe',
      phone: '+51900000001',
      establishmentId: null,
      isPrimary: true,
      validFrom: '2026-01-01',
      establishment: 'CALLAO',
    },
    {
      contactTypeCode: 'OPERATIONS',
      fullName: 'Jorge Prueba Salas',
      jobTitle: 'Coordinador de operaciones',
      email: null,
      phone: '+51900000002',
      establishmentId: null,
      isPrimary: true,
      validFrom: '2026-01-01',
      establishment: 'PIURA',
    },
    {
      contactTypeCode: 'BILLING',
      fullName: 'Rosa Demostración Vera',
      jobTitle: null,
      email: 'cobranza@ejemplo.pe',
      phone: null,
      establishmentId: null,
      isPrimary: false,
      validFrom: '2025-03-01',
      validTo: '2025-12-31',
      status: 'Inactive',
      deactivatedAt: '2026-01-05T15:00:00.000+00:00',
      deactivatedBy: 'carga-inicial',
      deactivationReason: 'Dejó el cargo',
    },
  ],
  ACME: [
    {
      contactTypeCode: 'BILLING',
      fullName: 'Carlos Ficticio Díaz',
      jobTitle: 'Analista de cuentas por pagar',
      email: 'pagos@acme.ejemplo.pe',
      phone: '+51900000011',
      establishmentId: null,
      isPrimary: true,
      validFrom: '2026-02-01',
    },
    {
      contactTypeCode: 'CUSTOMS',
      fullName: 'Ana Muestra Quispe',
      jobTitle: 'Encargada de comercio exterior',
      email: 'aduanas@acme.ejemplo.pe',
      phone: null,
      establishmentId: null,
      isPrimary: false,
      validFrom: '2026-02-01',
    },
  ],
};

/** Contactos de ejemplo de las organizaciones de la semilla que estén en el almacén; ids deterministas. */
export function seedContacts(store: MdmMockStore): void {
  let sequence = 0;
  for (const [code, specs] of Object.entries(SPECS)) {
    const party = [...store.parties.values()].find((item) => item.code === code);
    if (party === undefined) continue;
    for (const { establishment, ...spec } of specs) {
      sequence += 1;
      const establishmentId = establishment === undefined ? spec.establishmentId : (party.establishments.find((item) => item.code === establishment)?.id ?? null);
      const id = `c1000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`;
      store.contacts.set(id, {
        id,
        partyId: party.id,
        status: 'Active',
        validTo: null,
        deactivatedAt: null,
        deactivatedBy: null,
        deactivationReason: null,
        ...spec,
        establishmentId,
        ...AUDIT,
      });
    }
  }
}
