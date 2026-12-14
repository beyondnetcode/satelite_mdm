/**
 * Las secciones de UX-MDM-001 §5.4 (SU-MDM-09) más «Contactos» (API-MDM-002 0.20.0, ADR-0294), que solo ve quien tiene
 * `contact.read`, y «Unidades de negocio» (PROP-MDM-006 §9.1), tras «Roles», que solo existe con el rol habilitante no terminado o
 * con historia (DA-11). La sección vive en la dirección (`?seccion=`).
 */
export const PARTY_SECTIONS = ['datos', 'identificadores', 'roles', 'unidades-negocio', 'establecimientos', 'contactos', 'relaciones', 'referencias', 'historial'] as const;
export type PartySection = (typeof PARTY_SECTIONS)[number];

export function isPartySection(value: string | undefined): value is PartySection {
  return PARTY_SECTIONS.some((section) => section === value);
}
