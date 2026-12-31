/**
 * Las secciones de UX-MDM-001 §5.4 (SU-MDM-09) más «Contactos» (API-MDM-002 0.20.0, ADR-0294), que solo ve quien tiene
 * `contact.read`, y «Unidades de negocio» (PROP-MDM-006 §9.1), tras «Roles», que solo existe con el rol habilitante no terminado o
 * con historia (DA-11). La sección vive en la dirección (`?section=`).
 */
export const PARTY_SECTIONS = ['details', 'identifiers', 'roles', 'business-units', 'establishments', 'contacts', 'relationships', 'references', 'history'] as const;
export type PartySection = (typeof PARTY_SECTIONS)[number];

export function isPartySection(value: string | undefined): value is PartySection {
  return PARTY_SECTIONS.some((section) => section === value);
}
