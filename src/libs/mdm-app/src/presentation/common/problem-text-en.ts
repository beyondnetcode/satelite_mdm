import type { PartyStatus } from '@mdm/contracts';
import { formatCivilDate } from '@suite/ui';
import type { ProblemContext, ProblemEntry, ProblemEntryCode, ProblemText, ValidationDetailCode } from './problem-text.ts';

/**
 * Microcopia en inglés de los errores del contrato: mismas claves y misma forma que la española de `problem-text.ts`.
 * El español es el texto por defecto; este módulo solo aporta la contraparte.
 */

type NotFoundSubject = NonNullable<ProblemContext['notFoundSubject']>;

/** Los sujetos de `common.not_found` llegan en español desde las pantallas: aquí, su forma en inglés. */
const NOT_FOUND_SUBJECT: Readonly<Record<NotFoundSubject, string>> = {
  'el socio de negocio': 'the business partner',
  'el establecimiento': 'the establishment',
  'el rol': 'the role',
  'la relación': 'the relationship',
  'la clasificación': 'the classification',
  'la referencia': 'the reference',
  'el tipo de rol': 'the role type',
  'el contacto': 'the contact',
  'el tipo de contacto': 'the contact type',
  'el lugar de llenado': 'the filling site',
  'la zona de llenado': 'the filling zone',
  'el sistema externo': 'the external system',
  'el tipo de documento': 'the document type',
  'el servicio': 'the service',
  'el tipo de operación': 'the operation type',
  'el régimen': 'the regime',
  'el tipo de contenedor': 'the container type',
  'el tamaño de contenedor': 'the container size',
  'la tecnología de contenedor': 'the container technology',
  'el tipo de producto': 'the product type',
  'el tipo de embarque': 'the shipment type',
  'la categoría IMO': 'the IMO category',
  'el IMO': 'the IMO class',
  'el lugar': 'the place',
  'el país': 'the country',
  'el puerto': 'the port',
  'la importación': 'the import',
  'la sucesión': 'the succession',
  'la zona postal': 'the postal zone',
  'el esquema': 'the scheme',
  'la fuente': 'the source',
  'la categoría': 'the category',
  'la unidad de medida': 'the unit of measure',
  'el tipo de relación': 'the relationship type',
  'el tipo de afectación': 'the tax affectation type',
  'el código de detracción': 'the detraction code',
  'el inquilino': 'the tenant',
  'la sede': 'the site',
  'la unidad de negocio': 'the business unit',
  'la asociación': 'the association',
  'la nave': 'the vessel',
  'el producto': 'the product',
  'el sitio': 'the site',
};

/** «A», «A or B», «A, B or C». */
export function englishRoleList(names: readonly string[]): string {
  const [last, ...rest] = names.toReversed();
  if (last === undefined) return '';
  return rest.length === 0 ? last : `${rest.toReversed().join(', ')} or ${last}`;
}

const LAPSE_TEXT = { suspended: 'it is suspended', terminated: 'it is terminated', expired: 'it has expired', future: 'it has not started yet' } as const;

function roleRequiredMessage({ relationshipRoles: roles }: ProblemContext): string {
  if (roles === undefined || roles.roleNames.length === 0) return 'One of the two business partners does not have the role this relationship requires.';
  return roles.roleNames.length === 1
    ? `“${roles.partyName}” does not have the ${englishRoleList(roles.roleNames)} role, which this relationship requires.`
    : `“${roles.partyName}” has none of the roles ${englishRoleList(roles.roleNames)}, which this relationship requires.`;
}

function roleRequiredHint({ relationshipRoles: roles }: ProblemContext): string {
  return roles !== undefined && roles.roleNames.length > 1
    ? 'Assign one of them in its record, Roles tab, or choose another business partner.'
    : 'Assign it first in its record, Roles tab, or choose another business partner.';
}

function roleNotCurrentMessage({ relationshipRoles: roles }: ProblemContext): string {
  if (roles === undefined) return 'One of the two business partners has the role this relationship requires, but it is not in effect on the start date.';
  if (roles.held === undefined) return `“${roles.partyName}” has a role this relationship requires, but it is not in effect on the relationship’s start date.`;
  return `“${roles.partyName}” has the ${roles.held.name} role, but it is not in effect on the relationship’s start date (${LAPSE_TEXT[roles.held.lapse]}).`;
}

function roleNotCurrentHint({ relationshipRoles: roles }: ProblemContext): string {
  switch (roles?.held?.lapse) {
    case 'suspended':
      return 'Reactivate it in its record, Roles tab, or change the “From” date.';
    case 'terminated':
      return 'Assign it again in its record, Roles tab, or change the “From” date.';
    case 'expired':
    case 'future':
      return 'Change the “From” date or adjust the role’s validity in its record, Roles tab.';
    default:
      return 'Check the role in its record, Roles tab, or change the “From” date.';
  }
}

export const EN_PROGRAM_ERROR: ProblemEntry = {
  message: 'Something went wrong while sending the data. Nothing was saved.',
  hint: 'If it happens again, tell support the time it occurred.',
  reload: true,
};

const STATUS_WORD: Readonly<Record<PartyStatus, string>> = {
  Active: 'active',
  Suspended: 'suspended',
  Archived: 'archived',
  Merged: 'merged',
};

const ROLE_CHANGED: ProblemEntry = {
  message: 'This role changed status while you were viewing it.',
  reload: true,
};

function alreadyIn(status: PartyStatus): ProblemEntry {
  return {
    message: (context) => `The business partner was already ${STATUS_WORD[context.partyStatus ?? status]}. Someone else changed it recently.`,
    reload: true,
  };
}

const CODE_RULE = 'The code starts with a letter and contains only letters, numbers and underscores, 2 to 50 characters.';

export const EN_ENTRIES: Readonly<Record<ProblemEntryCode, ProblemEntry>> = {
  'party.person_not_supported': {
    message: 'For now, only organizations can be registered.',
  },
  'party.code_not_unique': {
    message: 'A business partner with this code already exists, even if it is archived.',
    hint: 'Use a different code.',
  },
  'party.archived': {
    message: 'This business partner is archived and can no longer be modified.',
    reload: true,
  },
  'party.merged': {
    message: 'This business partner was merged into another and can no longer be modified.',
    reload: true,
  },
  'party.already_active': alreadyIn('Active'),
  'party.already_suspended': alreadyIn('Suspended'),
  'party.not_active': {
    message: 'The business partner is suspended: roles cannot be assigned or reactivated, and establishments cannot be opened or reactivated.',
    hint: 'Activate it first, if you have permission.',
  },
  'party.identifier.scheme_unknown': {
    message: (context) =>
      context.countryName === undefined ? 'This scheme does not exist or is deactivated.' : `This scheme does not exist, is deactivated or is not from ${context.countryName}.`,
    hint: 'Choose a scheme from the list.',
  },
  'party.identifier.scheme_not_allowed': {
    message: 'This scheme is not allowed for organizations.',
    hint: 'Choose another scheme, for example RUC.',
  },
  'party.identifier.invalid_format': {
    message: (context) =>
      context.scheme === undefined ? 'The value does not match the scheme’s format.' : `The value does not match the ${context.scheme.name} format. ${context.scheme.hint}`,
    hint: 'Correct the value.',
  },
  'party.identifier.check_digit_invalid': {
    message: 'The RUC is not valid: check the last digit.',
    hint: 'Correct the value.',
  },
  'party.identifier.duplicate': {
    message: 'This identifier already belongs to another business partner.',
  },
  'party.identifier.primary_exists': {
    message: (context) =>
      context.currentPrimary === undefined ? 'There is already a current primary identifier.' : `There is already a current primary identifier (${context.currentPrimary}).`,
    hint: 'Check “Replaces the current primary” or uncheck “Is primary”.',
  },
  'party.identifier.primary_required': {
    message: 'You cannot expire the primary identifier without another one to replace it.',
    hint: 'First add a new primary with “Replaces the current primary”.',
  },
  'party.identifier.fiscal_required': {
    message: 'This is the last current tax identifier and the business partner is a group company.',
    hint: 'Add another tax identifier before expiring this one.',
  },
  'party.identifier.already_expired': {
    message: 'This identifier had already expired.',
    reload: true,
  },
  'party.role.type_unknown': {
    message: 'This role type is no longer available.',
    hint: 'Choose another type.',
  },
  'party.role.type_not_allowed': {
    message: 'This role is not allowed for organizations.',
    hint: 'Choose another type.',
  },
  'party.role.fiscal_identifier_required': {
    message: 'To be a group company, the business partner needs a current tax identifier.',
    hint: 'Add a tax identifier and assign the role again.',
  },
  'party.role.overlap': {
    message: ({ overlappingRole: role }) =>
      role === undefined
        ? 'It already has that role on overlapping dates.'
        : `It already has the ${role.name} role from ${formatCivilDate(role.validFrom)} to ${role.validTo === null ? 'no end date' : formatCivilDate(role.validTo)}, and the dates overlap.`,
    hint: 'Change the dates or terminate the other role.',
    reload: true,
  },
  'party.role.company_invalid': {
    message: 'The chosen company is no longer a current group company.',
    hint: 'Choose another company or leave the role for all of them.',
    reload: true,
  },
  'party.role.company_not_allowed': {
    message: 'The “Group company” role applies to all of them: it is not assigned per company.',
    hint: 'Remove the company.',
  },
  'party.classification.overlap': {
    message: 'It already has a classification of that type on those dates.',
    hint: 'Reload to see the existing one and change the date.',
    reload: true,
  },
  'party.classification.already_ended': {
    message: 'This classification had already ended. Someone else changed it recently.',
    reload: true,
  },
  'party.classification.scheme_unknown': {
    message: 'This classification type is no longer available.',
    hint: 'Choose another one.',
  },
  'party.classification.value_unknown': {
    message: 'This value is no longer available.',
    hint: 'Choose another one.',
  },
  'establishment.purpose_default_exists': {
    message: 'Another active establishment is already the default for that use. There can only be one per use.',
    hint: 'Uncheck “Default” here or on the other one.',
    reload: true,
  },
  'party.role.already_active': ROLE_CHANGED,
  'party.role.already_suspended': ROLE_CHANGED,
  'party.role.terminated': ROLE_CHANGED,
  'establishment.location_not_found': { message: 'That site is no longer registered.', hint: 'Choose another one.' },
  'establishment.location_not_usable': { message: 'That site is inactive or not currently valid: it can’t be chosen.', hint: 'Choose another one or reactivate it in “Sites”.' },
  'establishment.location_without_address': { message: 'That site has no address, and an establishment needs one.', hint: 'Add it in “Sites” or choose another one.' },
  'tenant_company.party_not_found': { message: 'The business partner chosen as the tenant’s company no longer exists.', hint: 'Choose another partner.', reload: true },
  'tenant_company.party_not_eligible': { message: 'That partner can’t be the tenant’s company: it must be active and have a current “Group company” role.', hint: 'Assign the role or choose another partner.', reload: true },
  'establishment.location_required': { message: 'This establishment uses a registered site: it can’t go back to its own address.', hint: 'Choose another site.', reload: true },
  'filling_site.location_not_found': { message: 'That site is no longer registered.', hint: 'Choose another one.' },
  'filling_site.location_not_usable': { message: 'That site is inactive or not currently valid: it can’t be chosen.', hint: 'Choose another one or reactivate it in “Sites”.' },
  'location.code_not_unique': { message: 'There is already a site with this code, even if it is inactive.', hint: 'Use another code.' },
  'location.already_active': { message: 'The site was already active. Someone else changed it recently.', reload: true },
  'location.already_inactive': { message: 'The site was already inactive. Someone else changed it recently.', reload: true },
  'location.type_unknown': { message: 'This site type is no longer available.', hint: 'Choose another one.' },
  'location.country_immutable': { message: 'The country of a site can’t be changed: in another country it is another site.', hint: 'Register a new one.' },
  'location.address_cannot_be_removed': { message: 'The address of a site can be corrected but not removed.', hint: 'Enter the right address.' },
  'location.point_source_not_storable': { message: 'That point comes from a source that doesn’t allow saving it.', hint: 'Suggest it again or enter it by hand.' },
  'geocoding.not_configured': { message: 'The point can’t be suggested yet: the service isn’t set up.', hint: 'Enter it by hand.' },
  'geocoding.unavailable': { message: 'The service that suggests the point isn’t responding.', hint: 'Try again later or enter it by hand.' },
  'location.parent_not_found': { message: 'The site that contains it is no longer registered.', hint: 'Choose another one.' },
  'location.parent_cycle': { message: 'A site can’t be inside itself or inside one it already contains.', hint: 'Choose another one.' },
  'location.identifier.duplicate': { message: 'That identifier already belongs to this site or another one on those dates.', hint: 'Check the value or end the other one first.' },
  'location.identifier.already_ended': { message: 'This identifier had already ended. Someone else changed it recently.', reload: true },
  'establishment.kind_unknown': {
    message: 'This establishment type is no longer available.',
    hint: 'Choose another type.',
  },
  'establishment.kind_not_supported': {
    message: 'Warehouses cannot be registered here yet.',
    hint: 'Choose headquarters, branch or plant.',
  },
  'establishment.code_not_unique': {
    message: 'The business partner already has an establishment with this code, even if it is closed.',
    hint: 'Use a different code.',
  },
  'establishment.principal_exists': {
    message: ({ principal }) =>
      principal === undefined
        ? 'There is already another active principal establishment. Only one can be active.'
        : `The current principal is ${principal.code} · ${principal.name}. Only one can be active.`,
    hint: 'Uncheck “Principal” or remove the mark from the current one first.',
    reload: true,
  },
  'establishment.already_active': {
    message: ({ establishmentActive }) => `The establishment was already ${establishmentActive === false ? 'inactive' : 'active'}.`,
    reload: true,
  },
  'establishment.already_inactive': {
    message: ({ establishmentActive }) => `The establishment was already ${establishmentActive === true ? 'active' : 'inactive'}.`,
    reload: true,
  },
  'establishment.closed': {
    message: 'This establishment is closed and can no longer be modified.',
    reload: true,
  },
  'establishment.place_link_report_changed': {
    message: 'The number of sites that can be linked changed since the report was reviewed. None were linked.',
    hint: 'Generate the report again, review it and confirm the new number.',
  },
  'party_relationship.self_reference': {
    message: 'A business partner cannot have a relationship with itself.',
    hint: 'Choose another business partner.',
  },
  'party_relationship.cycle': {
    message: 'This relationship would create a cycle: a business partner cannot end up above itself.',
    hint: 'Choose another business partner or review the existing relationships.',
  },
  'party_relationship.kind_unknown': {
    message: 'This relationship type is no longer available.',
    hint: 'Choose another type.',
  },
  'party_relationship.party_not_found': {
    message: 'We could not find the other business partner.',
    hint: 'Search for it again.',
  },
  'party_relationship.party_not_active': {
    message: 'One of the two business partners is archived or merged.',
    hint: 'Choose an active or suspended business partner.',
  },
  'party_relationship.overlap': {
    message: ({ relationshipKindName: name }) =>
      name === undefined
        ? 'A relationship of that type already exists between these business partners on those dates.'
        : `A ${name} relationship already exists between these business partners on those dates.`,
    hint: 'Change the dates or end the existing relationship.',
  },
  'party_relationship.role_required': {
    message: roleRequiredMessage,
    hint: roleRequiredHint,
  },
  'party_relationship.role_not_current': {
    message: roleNotCurrentMessage,
    hint: roleNotCurrentHint,
  },
  'party_relationship.already_ended': {
    message: 'This relationship had already ended.',
    reload: true,
  },
  'external_reference.target_not_found': {
    message: 'We could not find the object you want to link.',
    reload: true,
  },
  'external_reference.target_not_active': {
    message: ({ referenceTarget }) =>
      referenceTarget === 'ESTABLISHMENT' ? 'It cannot be linked: the establishment is closed.' : 'It cannot be linked: the business partner is archived.',
    reload: true,
  },
  'external_reference.key_duplicate': {
    message: ({ externalKey }) =>
      externalKey === undefined
        ? 'The key is already linked to another object, even if it was unlinked.'
        : `The ${externalKey.system} key ${externalKey.key} is already linked to another object, even if it was unlinked.`,
  },
  'external_reference.already_unlinked': {
    message: 'This reference had already been unlinked.',
    reload: true,
  },
  'geo.code.duplicate': {
    message: 'A country or place with that code already exists, even if it has expired.',
    hint: 'Check the code or choose another.',
  },
  'geo.code.invalid_format': {
    message: 'The code does not match the format of its code system.',
    hint: 'Correct the code using the format shown next to the field.',
  },
  'geo.place.parent_not_found': {
    message: 'We could not find the selected parent place.',
    hint: 'Choose it again from the list.',
    reload: true,
  },
  'geo.place.parent_level_invalid': {
    message: 'This place’s level does not fit the territorial hierarchy.',
    hint: 'Choose a parent place that has a next level available.',
    reload: true,
  },
  'geo.place.historical': {
    message: 'A historical place cannot have new dependent places.',
    reload: true,
  },
  'geo.place.parent_inactive': {
    message: 'The parent place is deactivated and does not accept new places.',
    reload: true,
  },
  'geo.country.schema_not_declared': {
    message: 'This country does not have a territorial hierarchy yet.',
    hint: 'Declare it from the country’s record before registering its divisions.',
  },
  'geo.scheme.unknown': {
    message: 'The canonical scheme is no longer available.',
    hint: 'Reload the territorial hierarchy.',
    reload: true,
  },
  'geo.scheme.country_unknown': {
    message: 'The scheme’s country is not registered.',
    hint: 'Register the country first or leave the scheme as global.',
  },
  'geo.scheme.system_managed': {
    message: 'This code system is managed by MDM and cannot be edited, deactivated or activated.',
    hint: 'If you need another one, register a new code system.',
  },
  'geo.scheme.not_applicable': {
    message: 'The scheme does not apply to the country or place type.',
    hint: 'Check the territorial hierarchy.',
    reload: true,
  },
  'geo.source.unknown': {
    message: 'The selected source is no longer available.',
    hint: 'Choose a source from the updated list.',
    reload: true,
  },
  'geo.place.type_not_supported': {
    message: 'This type of place does not support this change.',
  },
  'party_role_type.code_duplicate': {
    message: 'A role type with this code already exists, even if it is deactivated.',
    hint: 'Use a different code.',
  },
  'party_role_type.code_invalid': {
    message: CODE_RULE,
    hint: 'Correct the code.',
  },
  'party_contact.party_type_not_allowed': {
    message: 'Only organizations have contacts.',
  },
  'party_contact.type_unknown': {
    message: 'This contact type is no longer in the catalog.',
    hint: 'Choose another type from the updated list.',
    reload: true,
  },
  'party_contact.type_inactive': {
    message: 'This contact type is deactivated: it is no longer used for new contacts or when changing the type.',
    hint: 'Choose another type or ask for it to be reactivated in “Contact types”.',
    reload: true,
  },
  'party_contact.establishment_not_found': {
    message: 'The chosen establishment does not belong to this business partner or no longer exists.',
    hint: 'Choose another establishment or keep the contact for the whole business partner.',
    reload: true,
  },
  'party_contact.establishment_closed': {
    message: 'The chosen establishment is closed.',
    hint: 'Choose another establishment or keep the contact for the whole business partner.',
  },
  'party_contact.primary_exists': {
    message: ({ contactPrimary }) =>
      contactPrimary === undefined
        ? 'There is already a primary contact of this type. Someone else marked it recently.'
        : `There is already a primary contact of this type: ${contactPrimary}.`,
    hint: 'Check “Replaces the current primary” or uncheck “Primary”.',
    reload: true,
  },
  'party_contact.inactive': {
    message: 'This contact is already deactivated and cannot be changed. Someone else deactivated it recently.',
    reload: true,
  },
  'party_contact.already_inactive': {
    message: 'This contact was already deactivated. Someone else changed it recently.',
    reload: true,
  },
  'filling_site.code_not_unique': {
    message: 'The business partner already has a filling site with this code, even if it is closed.',
    hint: 'Use a different code.',
  },
  'filling_site.establishment_closed': {
    message: 'The establishment is closed: it does not accept new or reactivated filling sites.',
    reload: true,
  },
  'filling_site.already_active': {
    message: 'This filling site was already active. Someone else changed it recently.',
    reload: true,
  },
  'filling_site.already_inactive': {
    message: 'This filling site was already inactive. Someone else changed it recently.',
    reload: true,
  },
  'filling_site.closed': {
    message: 'This filling site is closed and can no longer be modified, nor can its zones.',
    reload: true,
  },
  'filling_site.kind_not_supported': {
    message: 'This site type is no longer available.',
    hint: 'Choose another type from the updated list.',
    reload: true,
  },
  'filling_zone.code_not_unique': {
    message: 'The site already has a zone with this code, even if it is inactive.',
    hint: 'Use a different code.',
  },
  'filling_zone.already_active': {
    message: 'This zone was already active. Someone else changed it recently.',
    reload: true,
  },
  'filling_zone.already_inactive': {
    message: 'This zone was already inactive. Someone else changed it recently.',
    reload: true,
  },
  'filling_zone.capacity_exceeds_site': {
    message: 'A zone’s capacity cannot exceed its site’s capacity.',
    hint: 'Lower the zone’s capacity or raise the site’s.',
  },
  'contact_type.code_duplicate': {
    message: 'A contact type with this code already exists, even if it is deactivated.',
    hint: 'Use a different code.',
  },
  'contact_type.code_invalid': {
    message: CODE_RULE,
    hint: 'Correct the code.',
  },
  'contact_type.already_active': {
    message: 'This contact type was already active. Someone else changed it recently.',
    reload: true,
  },
  'contact_type.already_inactive': {
    message: 'This contact type was already deactivated. Someone else changed it recently.',
    reload: true,
  },
  'external_reference.system_unknown': {
    message: 'This system is not in the external systems catalog.',
    hint: 'Choose a system from the list.',
    reload: true,
  },
  'external_reference.system_inactive': {
    message: 'This system is deactivated and does not accept new references.',
    hint: 'Choose another system or ask for it to be reactivated.',
    reload: true,
  },
  'external_reference.instance_required': {
    message: 'This system has instances: choose one.',
    hint: 'Choose the instance from the list.',
  },
  'external_reference.instance_unknown': {
    message: 'This instance is not in the chosen system.',
    hint: 'Choose an instance from the list.',
    reload: true,
  },
  'external_reference.instance_inactive': {
    message: 'This instance is deactivated and does not accept new references.',
    hint: 'Choose another instance.',
    reload: true,
  },
  'external_reference.object_type_unknown': {
    message: 'This object type is not in the chosen system.',
    hint: 'Choose an object type from the list.',
    reload: true,
  },
  'external_reference.object_type_inactive': {
    message: 'This object type is deactivated and does not accept new references.',
    hint: 'Choose another object type.',
    reload: true,
  },
  'external_reference.object_type_not_applicable': {
    message: 'This object type is not used for what you are linking: the catalog reserves it for another MDM object type (business partner, site or service).',
    hint: 'Choose an object type from the list, which already shows only the matching ones.',
    reload: true,
  },
  'external_reference.system_not_referenceable': {
    message: 'This system does not accept external references: it does not store business partner or service keys.',
    hint: 'Choose another system from the list.',
    reload: true,
  },
  'external_system.internal_code_unknown': {
    message: 'Only a system with a suite acronym (DT, CNS, TMS, WMS, MDM, CMS, YMS, SIL, UMS or XMS) is “From the suite”.',
    hint: 'Choose “From the group” or “From customers”, or use the suite acronym.',
  },
  'external_system.code_duplicate': {
    message: 'A system with this code already exists, even if it is deactivated.',
    hint: 'Use a different code.',
  },
  'external_system.code_invalid': {
    message: 'The system code starts with a letter and contains only letters, numbers and underscores, 2 to 50 characters.',
    hint: 'Correct the code.',
  },
  'external_system.instance_code_invalid': {
    message: 'An instance code contains only letters, numbers, hyphens and underscores, up to 50 characters.',
    hint: 'Correct the instance code.',
  },
  'external_system.object_type_code_invalid': {
    message: 'An object type code contains only letters, numbers, hyphens and underscores, up to 50 characters.',
    hint: 'Correct the object type code.',
  },
  'external_system.instance_duplicate': {
    message: 'Two instances have the same code.',
    hint: 'Each instance needs a different code.',
  },
  'external_system.object_type_duplicate': {
    message: 'Two object types have the same code.',
    hint: 'Each object type needs a different code.',
  },
  'external_system.entry_removed': {
    message: 'An existing instance or object type cannot be removed: older references depend on it.',
    hint: 'Deactivate them instead of removing them.',
    reload: true,
  },
  'external_system.object_type_required': {
    message: 'An active system that accepts references needs at least one active object type; without it, nothing could be linked.',
    hint: 'This screen no longer edits object types. Ask the MDM team to review this system, or deactivate it.',
  },
  'external_system.applies_to_invalid': {
    message: 'An object type declares what it applies to with a value MDM does not recognize.',
    hint: 'Select only business partner, site or service.',
  },
  'external_system.already_active': {
    message: 'This system was already active. Someone else changed it recently.',
    reload: true,
  },
  'business_unit.code_duplicate': {
    message: 'A business unit with this code already exists, even if it is deactivated.',
    hint: 'Use a different code.',
  },
  'business_unit.code_invalid': {
    message: CODE_RULE,
    hint: 'Correct the code.',
  },
  'business_unit.already_active': {
    message: 'This business unit was already active. Someone else changed it recently.',
    reload: true,
  },
  'business_unit.already_inactive': {
    message: 'This business unit was already deactivated. Someone else changed it recently.',
    reload: true,
  },
  'party_business_unit.business_unit_unknown': {
    message: 'This business unit is not in the catalog.',
    hint: 'Choose a unit from the list.',
    reload: true,
  },
  'party_business_unit.business_unit_inactive': {
    message: 'This business unit is deactivated and is not assigned to more companies.',
    hint: 'Choose another unit or ask for it to be reactivated in “Business units”.',
    reload: true,
  },
  'party_business_unit.system_unknown': {
    message: 'One of the systems is not in the systems catalog.',
    hint: 'Choose the systems from the list.',
    reload: true,
  },
  'party_business_unit.system_inactive': {
    message: 'One of the systems is deactivated and cannot be added.',
    hint: 'Remove it from the list or ask for it to be reactivated in “Systems”.',
    reload: true,
  },
  'party_business_unit.system_not_assignable': {
    message: 'One of the systems is a customer system: it is not assigned to a business unit.',
    hint: 'Remove it from the list; only suite and group systems are used.',
    reload: true,
  },
  'party_business_unit.system_instance_unknown': {
    message: 'The chosen instance does not belong to that system, or the system does not declare instances.',
    hint: 'Choose an instance from the list or leave it empty.',
    reload: true,
  },
  'party_business_unit.system_instance_inactive': {
    message: 'The chosen instance is deactivated.',
    hint: 'Choose another instance or leave it empty.',
    reload: true,
  },
  'party_business_unit.system_duplicate': {
    message: 'A system appears twice in the list.',
    hint: 'Keep each system only once.',
  },
  'party_business_unit.system_date_outside_assignment': {
    message: 'A system’s start or end date falls outside the unit’s validity.',
    hint: 'Choose a date within the validity.',
  },
  'party_business_unit.validity_outside_role': {
    message: 'The validity must fall within that of the Group company role.',
    hint: 'Adjust the “From” and “To” dates.',
  },
  'party_business_unit.role_required': {
    message: 'The business partner does not have the Group company role in effect.',
    hint: 'Assign the role or reactivate it in the Roles tab.',
    reload: true,
  },
  'party_business_unit.overlap': {
    message: 'The company already has this business unit on those dates.',
    hint: 'Change the dates or end that assignment.',
    reload: true,
  },
  'party_business_unit.ended': {
    message: 'This business unit has already ended and cannot be changed. Someone else ended it recently.',
    hint: 'To operate it again, assign it again.',
    reload: true,
  },
  'identifier_scheme.code_duplicate': {
    message: 'A document type with this code already exists, even if it is deactivated.',
    hint: 'Use a different code.',
  },
  'identifier_scheme.code_invalid': {
    message: 'The code has two country letters, a hyphen and letters, numbers or underscores, and starts with the chosen country.',
    hint: 'Correct the code, for example AR-CUIT.',
  },
  'identifier_scheme.country_unknown': {
    message: 'This country does not exist in Geography or is deactivated.',
    hint: 'Choose another country.',
  },
  'identifier_scheme.pattern_invalid': {
    message: 'The pattern is not valid: it must start with ^, end with $ and not use shortcuts such as \\d, lookaround or group references.',
    hint: 'Correct the pattern or leave it empty.',
  },
  'identifier_scheme.length_invalid': {
    message: 'The length ranges from 1 to 50 characters and the minimum cannot exceed the maximum.',
    hint: 'Correct the lengths.',
  },
  'identifier_scheme.example_invalid': {
    message: 'The example does not match this document type’s length or pattern.',
    hint: 'Correct the example or remove it.',
  },
  'identifier_scheme.in_use': {
    message: 'Documents of this type are already registered: the pattern, length and tax flag cannot be changed, and who it applies to cannot be narrowed.',
    hint: 'Change only the texts or widen who can have it.',
    reload: true,
  },
  'relationship_kind.role_type_unknown': {
    message: 'One of the chosen roles no longer exists in the role types catalog.',
    hint: 'Reload the list of roles and choose again.',
    reload: true,
  },
  'relationship_kind.end_rule_required': {
    message: 'This end requires at least one role: it cannot be left open to any business partner.',
    hint: 'Select at least one role for that end.',
  },
  'relationship_kind.role_type_inactive': {
    message: 'One of the roles you are adding is deactivated.',
    hint: 'Reactivate it in “Role types” or choose another.',
  },
  'relationship_kind.role_in_use': {
    message: 'Current relationships depend on a role you are removing: their business partners would no longer meet the rule.',
    hint: 'Review the list of affected relationships: assign those business partners another allowed role or end the relationships before removing it.',
  },
  'identifier_scheme.already_active': {
    message: 'This document type was already active. Someone else changed it recently.',
    reload: true,
  },
  'identifier_scheme.already_inactive': {
    message: 'This document type was already deactivated. Someone else changed it recently.',
    reload: true,
  },
  'external_system.already_inactive': {
    message: 'This system was already deactivated. Someone else changed it recently.',
    reload: true,
  },
  'service_category.code_not_unique': {
    message: 'This code already identifies another category. A code is never reused, even if it is inactive.',
    hint: 'Use a different code.',
  },
  'service_category.code_invalid': {
    message: 'The category code starts with a letter and contains unaccented letters, numbers and underscores, 2 to 50 characters.',
    hint: 'Correct the code.',
  },
  'service_category.code_immutable': {
    message: 'A category’s code cannot be changed.',
    hint: 'If the code is wrong, create another category and deactivate this one.',
    reload: true,
  },
  'service_category.already_active': {
    message: 'This category was already active. Someone else changed it recently.',
    reload: true,
  },
  'service_category.already_inactive': {
    message: 'This category was already deactivated. Someone else changed it recently.',
    reload: true,
  },
  'unit_of_measure.code_not_unique': {
    message: 'This code already identifies another unit of measure. A code is never reused, even if it is inactive.',
    hint: 'Use a different code.',
  },
  'unit_of_measure.code_invalid': {
    message: 'The unit code starts with a letter and contains unaccented letters, numbers and underscores, 2 to 50 characters.',
    hint: 'Correct the code.',
  },
  'unit_of_measure.code_immutable': {
    message: 'A unit of measure’s code cannot be changed.',
    hint: 'If the code is wrong, create another unit and deactivate this one.',
    reload: true,
  },
  'unit_of_measure.already_active': {
    message: 'This unit of measure was already active. Someone else changed it recently.',
    reload: true,
  },
  'unit_of_measure.already_inactive': {
    message: 'This unit of measure was already deactivated. Someone else changed it recently.',
    reload: true,
  },
  'tax_affectation_type.code_not_unique': {
    message: 'This code already identifies another tax affectation type, in this or another country. A code is never reused, even if it is inactive.',
    hint: 'Use a different code.',
  },
  'tax_affectation_type.code_invalid': {
    message: 'The code starts with the country and a hyphen, followed by unaccented letters, numbers or hyphens (for example, PE-10).',
    hint: 'Correct the code.',
  },
  'tax_affectation_type.official_code_invalid': {
    message: 'The official code contains only unaccented letters and numbers, up to 10 characters (for example, 10).',
    hint: 'Correct the official code.',
  },
  'tax_affectation_type.code_immutable': {
    message: 'A tax affectation type’s code cannot be changed.',
    hint: 'If the code is wrong, create another one and deactivate this one.',
    reload: true,
  },
  'tax_affectation_type.already_active': {
    message: 'This tax affectation type was already active. Someone else changed it recently.',
    reload: true,
  },
  'tax_affectation_type.already_inactive': {
    message: 'This tax affectation type was already deactivated. Someone else changed it recently.',
    reload: true,
  },
  'detraction_code.code_not_unique': {
    message: 'This code already identifies another detraction code, in this or another country. A code is never reused, even if it is inactive.',
    hint: 'Use a different code.',
  },
  'detraction_code.code_invalid': {
    message: 'The code starts with the country and a hyphen, followed by unaccented letters, numbers or hyphens (for example, PE-037).',
    hint: 'Correct the code.',
  },
  'detraction_code.official_code_invalid': {
    message: 'The official code contains only unaccented letters and numbers, up to 10 characters (for example, 037).',
    hint: 'Correct the official code.',
  },
  'detraction_code.code_immutable': {
    message: 'A detraction code’s code cannot be changed.',
    hint: 'If the code is wrong, create another one and deactivate this one.',
    reload: true,
  },
  'detraction_code.already_active': {
    message: 'This detraction code was already active. Someone else changed it recently.',
    reload: true,
  },
  'detraction_code.already_inactive': {
    message: 'This detraction code was already deactivated. Someone else changed it recently.',
    reload: true,
  },
  'detraction_code.rate_invalid': {
    message: 'Each rate ranges from 0 to 100, with at most two decimals.',
    hint: 'Correct the rate.',
  },
  'detraction_code.rates_overlap': {
    message: 'Two rate periods overlap: only one rate can apply on any given day.',
    hint: 'Set “To” on the earlier period to the day before the next one starts.',
  },
  'logistics.code_not_unique': {
    message: 'This code already exists in the catalog. A code is never reused, even if it is inactive.',
    hint: 'Use a different code.',
  },
  'logistics.code_invalid': {
    message: 'The code contains unaccented letters, numbers and hyphens, up to 20 characters.',
    hint: 'Correct the code.',
  },
  'logistics.code_immutable': {
    message: 'The code cannot be changed.',
    hint: 'If the code is wrong, create another one and deactivate this one.',
    reload: true,
  },
  'logistics.regime_unknown': {
    message: 'The chosen regime does not exist in the catalog.',
    hint: 'Choose another regime.',
  },
  'logistics.regime_inactive': {
    message: 'The regime is inactive or unassigned.',
    hint: 'Activate the regime first or choose another.',
  },
  'logistics.regime_has_active_types': {
    message: 'You cannot deactivate the regime: active operation types use it.',
    hint: 'Deactivate those operation types first.',
  },
  'logistics.country_unknown': {
    message: 'The country does not exist in Geography.',
    hint: 'Choose another country.',
  },
  'logistics.shipment_type.modality_invalid': {
    message: 'The modality is not one of the allowed ones.',
    hint: 'Choose a modality from the list.',
  },
  'logistics.already_active': {
    message: 'It was already active. Someone else changed it recently.',
    reload: true,
  },
  'logistics.already_inactive': {
    message: 'It was already deactivated. Someone else changed it recently.',
    reload: true,
  },
  'logistics.container_type.reefer_locked': {
    message: '“Refrigerated” was locked at the first activation.',
    hint: 'For a different classification, create another type and deactivate this one.',
    reload: true,
  },
  'logistics.container_size.feet_locked': {
    message: 'The feet were locked at the first activation.',
    hint: 'For a different size, create another one and deactivate this one.',
    reload: true,
  },
  'filling_site.dangerous_goods_not_accepted': {
    message: 'The site does not accept dangerous goods: it cannot specify IMO classes.',
    hint: 'Check “Accepts dangerous goods (IMO)” or leave the list empty.',
  },
  'filling_site.dangerous_goods_unknown': {
    message: 'One of the chosen IMO classes does not exist in the IMO classes catalog.',
    hint: 'Remove it and choose another from the list.',
  },
  'filling_site.dangerous_goods_inactive': {
    message: 'One of the chosen IMO classes was deactivated while you were filling in the form.',
    hint: 'Remove it or ask for it to be reactivated in “IMO classes”.',
  },
  'logistics.dangerous_goods_class_unknown': {
    message: 'The chosen category does not exist in the catalog.',
    hint: 'Choose another category.',
  },
  'logistics.dangerous_goods_division.class_mismatch': {
    message: 'The IMO code does not start with its category’s code.',
    hint: 'Correct the code: an IMO class in category 2 is 2.1, 2.2…',
  },
  'logistics.dangerous_goods_division.shape_mismatch': {
    message: 'The code does not have the shape the category requires.',
    hint: 'With divisions, the IMO code is n.m (2.1); without them, it is the category’s code (3).',
  },
  'logistics.dangerous_goods_class_inactive': {
    message: 'Its category is inactive: an IMO class can only be activated when its category is active.',
    hint: 'Activate the category first in the “Categories” tab.',
  },
  'logistics.dangerous_goods_class_in_use': {
    message: 'You cannot deactivate the category: it has active IMO classes.',
    hint: 'Deactivate its IMO classes first in the “IMO” tab.',
  },
  'logistics.dangerous_goods_import.file_invalid': {
    message: 'The file cannot be imported: it is not the IMO classes template or it exceeds the limits.',
    hint: 'Download the template, fill it in and upload it as .xlsx (up to 1 MB and 500 rows).',
  },
  'logistics.dangerous_goods_import.import_invalid': {
    message: 'The workbook has rows with errors: none were imported.',
    hint: 'Review the rows marked in the preview, correct them and preview again.',
  },
  'logistics.dangerous_goods_import.preview_stale': {
    message: 'The catalog or the file changed since the preview. Nothing was imported.',
    hint: 'Preview the file again.',
  },
  'logistics.port_institution.port_unknown': {
    message: 'The chosen port is not a port with a UN/LOCODE and port function.',
    hint: 'Choose another port from the list.',
  },
  'logistics.port_institution.port_inactive': {
    message: 'The port is inactive: an association with it cannot be created or reactivated.',
    hint: 'Reactivate the port first in “Ports” or choose another.',
  },
  'logistics.port_institution.institution_unknown': {
    message: 'The chosen institution is not an MDM business partner.',
    hint: 'Choose another institution from the list.',
  },
  'logistics.port_institution.institution_not_eligible': {
    message: 'The institution is not active or no longer has the “Port institution” role in effect.',
    hint: 'Check its record in “Business partners” or choose another.',
  },
  'logistics.port_institution.duplicate': {
    message: 'This port and this institution are already associated.',
    hint: 'If the association is deactivated, reactivate it instead of creating another.',
  },
  'logistics.port_institution.code_port_mismatch': {
    message: 'The code must start with the port’s UN/LOCODE and a hyphen.',
    hint: 'Correct the code suffix.',
  },
  'logistics.port_institution.gisis_invalid': {
    message: 'The GISIS number has the UN/LOCODE, a hyphen and four digits (PECLL-0046).',
    hint: 'Correct the GISIS number.',
  },
  'logistics.port_institution.gisis_port_mismatch': {
    message: 'The GISIS number is not from the association’s port: it must start with its UN/LOCODE.',
    hint: 'Correct the GISIS number.',
  },
  'logistics.port_institution.gisis_not_unique': {
    message: 'Another active association already uses that GISIS number.',
    hint: 'Deactivate the other association first or check the number.',
  },
  'logistics.vessel.imo_invalid': {
    message: 'The IMO number has 7 digits and the last one is a check digit: this one does not match.',
    hint: 'Check the number on the vessel’s certificate.',
  },
  'logistics.vessel.imo_not_unique': {
    message: 'A vessel with that IMO number already exists.',
    hint: 'Look for it in the list: if it is deactivated, reactivate it instead of creating another.',
  },
  'logistics.vessel.imo_immutable': {
    message: 'The IMO number cannot be edited.',
    hint: 'If it is wrong, the MDM Manager can correct it with a reason.',
    reload: true,
  },
  'logistics.vessel.flag_unknown': {
    message: 'The flag country does not exist in Geography or is inactive.',
    hint: 'Choose another country from the list.',
  },
  'logistics.vessel.shipping_line_unknown': {
    message: 'The chosen shipping line is not an MDM business partner.',
    hint: 'Choose another shipping line from the list.',
  },
  'logistics.vessel.shipping_line_not_eligible': {
    message: 'The shipping line is not active or no longer has the “Shipping line” role in effect.',
    hint: 'Check its record in “Business partners” or choose another shipping line.',
  },
  'logistics.vessel.call_sign_invalid': {
    message: 'The call sign contains letters and numbers, up to 10.',
    hint: 'Correct the call sign.',
  },
  'logistics.vessel.mmsi_invalid': {
    message: 'The MMSI has 9 digits.',
    hint: 'Correct the MMSI.',
  },
  'logistics.product.hs_code_invalid': {
    message: 'The tariff subheading has 10 digits (you can write it with dots).',
    hint: 'Correct the subheading.',
  },
  'logistics.product.product_types_invalid': {
    message: 'The list of product types is not valid: no duplicates and up to 20.',
    hint: 'Check the selected types.',
  },
  'logistics.product.product_type_unknown': {
    message: 'One of the product types does not exist in the catalog.',
    hint: 'Remove it and choose another from the list.',
  },
  'logistics.product.product_type_inactive': {
    message: 'One of the chosen product types is inactive.',
    hint: 'Remove it or activate it first in “Cargo types”.',
  },
  'logistics.product.temperature_invalid': {
    message: 'The temperature ranges from -60 to 60 °C, with one decimal, and the minimum does not exceed the maximum.',
    hint: 'Correct the temperature range.',
  },
  'logistics.product.dangerous_goods_division_unknown': {
    message: 'The chosen IMO class does not exist in the IMO classes catalog.',
    hint: 'Choose another IMO class from the list.',
  },
  'logistics.product.dangerous_goods_division_inactive': {
    message: 'The chosen IMO class is inactive.',
    hint: 'Choose another IMO class or activate it first in “IMO classes”.',
  },
  'logistics.product.un_number_invalid': {
    message: 'The UN number has 4 digits.',
    hint: 'Correct the UN number.',
  },
  'logistics.product.unit_unknown': {
    message: 'The unit of measure does not exist in the catalog.',
    hint: 'Choose another unit from the list.',
  },
  'logistics.product.unit_inactive': {
    message: 'The unit of measure is inactive.',
    hint: 'Choose another unit or activate it first in “Units of measure”.',
  },
  'logistics.product.weight_invalid': {
    message: 'The average weight is greater than 0 and up to 100,000 kg, with at most three decimals.',
    hint: 'Correct the weight.',
  },
  'logistics.product.volume_invalid': {
    message: 'The average volume is greater than 0 and up to 1,000 m³, with at most three decimals.',
    hint: 'Correct the volume.',
  },
  'logistics.port_institution.import_invalid': {
    message: 'The file has rows with errors: none were loaded.',
    hint: 'Correct the rows in the report and validate again.',
  },
  'validation.too_many_rows': {
    message: 'The file has more than 1,000 rows.',
    hint: 'Split it into several files.',
  },
  'validation.out_of_range': {
    message: 'The value is outside the allowed range.',
    hint: 'Correct the highlighted field.',
  },
  'address.country_unknown': {
    message: 'The address’s country does not exist in Geography.',
    hint: 'Choose the country from the list.',
  },
  'address.geo_place.not_found': {
    message: 'We could not find the chosen place.',
    hint: 'Choose the department, province and district again.',
  },
  'address.geo_place.not_active': {
    message: 'The chosen place is no longer current.',
    hint: 'Choose another district from the list.',
  },
  'address.geo_place.not_address_level': {
    message: 'The chosen place is not at a level that can be used for an address.',
    hint: 'Choose the district.',
  },
  'address.geo_place.country_mismatch': {
    message: 'The chosen place is not in the address’s country.',
    hint: 'Correct the country or choose the place again.',
  },
  'address.geo_place.required': {
    message: 'Choose the department, province and district.',
    hint: 'Addresses in Peru use a place from the list.',
  },
  'address.geo_place.text_mismatch': {
    message: 'The address texts do not match the chosen place.',
    hint: 'Choose the place again: the texts fill in automatically.',
  },
  'party_role_type.edifact_invalid': {
    message: 'The UN/EDIFACT 3035 code is two letters.',
    hint: 'Correct the code, for example CN.',
  },
  'party_role_type.already_active': {
    message: 'This role type was already active. Someone else changed it recently.',
    reload: true,
  },
  'party_role_type.already_inactive': {
    message: 'This role type was already deactivated. Someone else changed it recently.',
    reload: true,
  },
  'party_role_type.inactive': {
    message: 'This role type is deactivated: it is no longer assigned to new roles.',
    hint: 'Choose another type.',
    reload: true,
  },
  'geo.place.already_active': {
    message: 'This place was already active. Someone else changed it recently.',
    reload: true,
  },
  'geo.place.already_inactive': {
    message: 'This place was already deactivated. Someone else changed it recently.',
    reload: true,
  },
  'geo.place.has_children': {
    message: 'This place contains other active places, so it cannot be deactivated.',
    hint: 'Deactivate the places it contains first.',
  },
  'geo.place.name_duplicate': {
    message: 'There is already a place with that name within the same parent place.',
    hint: 'Check whether it is already registered or use a name that sets it apart.',
  },
  'geo.place.cycle': {
    message: 'That parent place is inside this same place: it would create a loop.',
    hint: 'Choose another parent place.',
  },
  'geo.country.level_in_use': {
    message: 'There are places registered at this country level, so the level cannot be removed or changed.',
    hint: 'Move or deactivate those places first.',
    reload: true,
  },
  'geo.country.level_order_invalid': {
    message: 'The country’s levels must be in order, from broadest to finest, with no gaps or repeats.',
    hint: 'Reorder the levels.',
  },
  'geo.scheme.code_duplicate': {
    message: 'A code scheme with that code already exists, even if it is deactivated.',
    hint: 'Use a different code.',
  },
  'geo.scheme.code_invalid': {
    message: 'The scheme code does not have the allowed format: uppercase letters, numbers and hyphens, 2 to 30 characters, starting with a letter.',
    hint: 'Correct the code.',
  },
  'geo.scheme.in_use': {
    message: 'Codes are already registered with this scheme: its pattern and prefix rule cannot be changed, nor can its maximum length be lowered.',
    hint: 'Change only the name, authority or source, or increase the length.',
    reload: true,
  },
  'geo.scheme.already_active': {
    message: 'This scheme was already active. Someone else changed it recently.',
    reload: true,
  },
  'geo.scheme.already_inactive': {
    message: 'This scheme was already deactivated. Someone else changed it recently.',
    reload: true,
  },
  'geo.code.current_exists': {
    message: 'This place already has a current code in that scheme.',
    hint: 'Expire the current code before adding the new one.',
  },
  'geo.code.canonical_required': {
    message: 'This is the place’s current canonical code and it cannot expire without another one to replace it.',
    hint: 'First add the code that replaces it.',
  },
  'geo.code.already_expired': {
    message: 'This code had already expired.',
    reload: true,
  },
  'geo.code.ambiguous': {
    message: 'That code exists in more than one scheme and we do not know which one you mean.',
    hint: 'Specify the scheme.',
  },
  'geo.code.country_mismatch': {
    message: 'The code does not belong to this place’s country.',
    hint: 'Check the code or the scheme.',
  },
  'geo.code.hierarchy_mismatch': {
    message: 'The code does not match the parent place’s code; for example, a district that does not belong to that province.',
    hint: 'Correct the code or the parent place.',
  },
  'geo.name.duplicate': {
    message: 'This place already has that name in that language.',
    hint: 'Use a different name.',
  },
  'geo.name.already_expired': {
    message: 'This name had already expired.',
    reload: true,
  },
  'geo.name.official_not_expirable': {
    message: 'The official name does not expire: the place must always have one.',
    hint: 'Register the new official name first.',
  },
  'geo.name.official_not_in_language': {
    message: 'This place does not have an official name in that language.',
    hint: 'Correct the one it has or add the name as an alternative.',
  },
  'geo.succession.participants_invalid': {
    message: 'The places do not match the type of change.',
    hint: 'Check that they belong to the same country and level, are not repeated, and leave the number of places the type requires.',
  },
  'geo.succession.pending_review': {
    message: 'One of the places is already in another unfinished succession.',
    hint: 'Decide that succession, or wait until it is applied, first.',
  },
  'geo.succession.successor_not_active': {
    message: 'One of the places that remain is not active.',
    hint: 'Activate it before approving.',
  },
  'geo.succession.already_decided': {
    message: 'This succession was already approved or rejected.',
    reload: true,
  },
  'geo.succession.same_actor': {
    message: 'You cannot decide a succession you proposed.',
    hint: 'Ask someone else with approval permission to review it.',
  },
  'geo.succession.not_approved': {
    message: 'The succession is not approved yet.',
    hint: 'Its addresses are decided once it is approved.',
  },
  'geo.succession.participant_not_failed': {
    message: 'That place has not failed.',
    reload: true,
  },
  'geo.address_review.target_invalid': {
    message: 'That place is not one of those that remain after the change.',
    hint: 'Choose one from the list.',
  },
  'geo.address_review.already_resolved': {
    message: 'What to do with this address was already decided.',
    reload: true,
  },
  'geo.postal_zone.code_duplicate': {
    message: 'The country already has a current zone with that postal code.',
    hint: 'Change the places of the existing one.',
  },
  'geo.postal_zone.already_expired': {
    message: 'This postal zone has already expired.',
    reload: true,
  },
  'geo.postal_zone.not_used_by_country': {
    message: 'This country does not use postal codes.',
    hint: 'This is set in its territorial division.',
  },
  'geo.postal_zone.invalid_format': {
    message: 'The postal code does not have the form the country uses.',
    hint: 'See the form on the country page.',
  },
  'geo.postal_zone.place_country_mismatch': {
    message: 'One of the places belongs to another country.',
    hint: 'Remove it: the zone and its places belong to the same country.',
  },
  'geo.postal_zone.place_unknown': {
    message: 'One of the places no longer exists.',
    hint: 'Remove it and search for it again.',
  },
  'geo.correspondence.duplicate': {
    message: 'That correspondence between codes is already registered.',
  },
  'geo.correspondence.already_expired': {
    message: 'This correspondence had already expired.',
    reload: true,
  },
  'geo.correspondence.code_unknown': {
    message: 'One of the two codes does not exist in its scheme.',
    hint: 'Check the codes.',
  },
  'geo.correspondence.self_reference': {
    message: 'A code cannot correspond to itself.',
    hint: 'Choose another code.',
  },
  'geo.trade_location.function_deprecated': {
    message: 'This foreign trade function is no longer used.',
    hint: 'Choose another function.',
  },
  'geo.trade_location.not_trade_location': {
    message: 'This place is not a foreign trade location.',
    hint: 'Choose another place.',
  },
  'geo.source.code_duplicate': {
    message: 'A source with that code already exists.',
    hint: 'Use a different code.',
  },
  'geo.source.evidence_required': {
    message: 'To declare a source as redistributable, the confirmation date and the evidence are required.',
    hint: 'Fill in both.',
  },
  'geo.import.duplicate_file': {
    message: 'This UNECE file was already imported.',
    hint: 'Open the existing import in “Imports”.',
  },
  'geo.import.not_ready': {
    message: 'This import is not ready for review yet, or no longer is.',
    reload: true,
  },
  'geo.import.not_reviewed': {
    message: 'Some differences still need your decision.',
    hint: 'Decide each one in “Needs decision” and approve again.',
  },
  'geo.import.stale': {
    message: 'The catalog changed after these differences were calculated.',
    hint: 'Upload the file again to recalculate them.',
  },
  'geo.import.already_decided': {
    message: 'This import was already approved or rejected.',
    reload: true,
  },
  'geo.import.same_actor': {
    message: 'You cannot approve or reject an import you uploaded.',
    hint: 'Ask someone else with approval permission to review it.',
  },
  'geo.import.file_unsupported': {
    message: 'The file does not have this source’s format.',
    hint: 'Make sure it is the UNECE release in CSV or ZIP.',
  },
  'geo.import.diff_not_found': {
    message: 'One of the differences no longer belongs to this import.',
    reload: true,
  },
  'request.payload_too_large': {
    message: 'The file exceeds 50 MB.',
    hint: 'Upload the release compressed as ZIP.',
  },
  'geo.license.restricted': {
    message: 'This data is for Organización internal use only and is not provided to external customers.',
    hint: 'Ask your manager for access.',
  },
  'validation.search_too_broad': {
    message: 'The content search is too broad.',
    hint: 'Choose a country or a parent place to narrow it down.',
  },
  'validation.failed': {
    message: 'It could not be saved: the server did not accept one of the values.',
    hint: 'Check the data and try again. If it happens again, tell support the time it occurred.',
  },
  'request.malformed': EN_PROGRAM_ERROR,
  'request.method_not_allowed': EN_PROGRAM_ERROR,
  'request.unsupported_media_type': EN_PROGRAM_ERROR,
  'precondition.required': EN_PROGRAM_ERROR,
  'auth.unauthenticated': { message: 'Your session has ended.' },
  'auth.user_required': { message: 'Your session has ended.' },
  'auth.forbidden': {
    message: 'You do not have permission for this action.',
    hint: 'Ask your manager for the permission.',
  },
  'tenant.code_not_unique': {
    message: 'A tenant with this code already exists, even if it is archived. A code is never reused.',
    hint: 'Use a different code.',
  },
  'tenant.archived': {
    message: 'This tenant is archived and can no longer be modified.',
    reload: true,
  },
  'tenant.already_active': {
    message: 'The tenant was already active. Someone else changed it recently.',
    reload: true,
  },
  'tenant.already_suspended': {
    message: 'The tenant was already suspended. Someone else changed it recently.',
    reload: true,
  },
  'tenant.not_active': {
    message: 'The tenant is suspended: sites cannot be opened or reactivated.',
    hint: 'Reactivate the tenant first.',
  },
  'tenant.party_not_found': {
    message: 'The chosen business partner no longer exists in MDM.',
    hint: 'Search for it again.',
  },
  'tenant.party_not_organization': {
    message: 'Only an organization can be linked, not a person.',
    hint: 'Choose another business partner.',
  },
  'tenant.party_not_linkable': {
    message: 'The chosen business partner is archived or merged and cannot be linked.',
    hint: 'Choose another business partner.',
  },
  'tenant.party_already_linked': {
    message: 'That business partner is already linked to another tenant. A business partner can be at most one tenant.',
    hint: 'Choose another business partner or unlink it from the other tenant.',
  },
  'tenant.already_linked': {
    message: 'The tenant was already linked to a business partner. Someone else changed it recently.',
    reload: true,
  },
  'tenant.not_linked': {
    message: 'The tenant was no longer linked. Someone else changed it recently.',
    reload: true,
  },
  'tenant.branch_proposal_pending': {
    message: 'There is an undecided proposal of sites from the business partner.',
    hint: 'Confirm or reject it before continuing.',
    reload: true,
  },
  'tenant.no_branch_proposal': {
    message: 'There is no longer a site proposal to decide. Someone else decided it recently.',
    reload: true,
  },
  'tenant.branches_from_organization': {
    message: 'A linked tenant’s sites are its business partner’s establishments and are edited there.',
    hint: 'Open the business partner to change them.',
    reload: true,
  },
  'tenant.data_from_organization': {
    message: 'A linked tenant’s name and identifier are those of its business partner and are edited there.',
    hint: 'Open the business partner to change them.',
    reload: true,
  },
  'tenant.parent_not_found': {
    message: 'The chosen parent tenant no longer exists.',
    reload: true,
  },
  'tenant.parent_self': {
    message: 'A tenant cannot be its own parent.',
  },
  'tenant.parent_cycle': {
    message: 'The chosen parent depends on this tenant: it would create a cycle.',
  },
  'tenant.parent_archived': {
    message: 'An archived tenant cannot be a parent.',
  },
  'tenant.branch.code_not_unique': {
    message: 'The tenant already has a site with this code, even if it is closed.',
    hint: 'Use a different code.',
  },
  'tenant.branch.principal_exists': {
    message: ({ principal }) =>
      principal === undefined
        ? 'There is already another active principal site. Only one can be active.'
        : `The current principal is ${principal.code} · ${principal.name}. Only one can be active.`,
    hint: 'First remove its principal mark.',
  },
  'tenant.branch.already_active': {
    message: 'The site was already active. Someone else changed it recently.',
    reload: true,
  },
  'tenant.branch.already_inactive': {
    message: 'The site was already inactive. Someone else changed it recently.',
    reload: true,
  },
  'tenant.branch.closed': {
    message: 'This site is closed and can no longer be modified.',
    reload: true,
  },
  'tenant.branch.code_conflict': {
    message: 'An establishment of the business partner has the code of another of the tenant’s own sites. Nothing was unlinked.',
    hint: 'Change the code of one of the two before unlinking.',
  },
  'common.not_found': {
    message: ({ notFoundSubject = 'el socio de negocio' }) => `We could not find ${NOT_FOUND_SUBJECT[notFoundSubject]}. The link may be wrong.`,
    reload: true,
  },
  'precondition.failed': {
    message: 'Someone else changed this business partner while you were editing. Your changes are still here.',
  },
  'server.unexpected_error': {
    message: 'We could not complete the action. Nothing was saved.',
    hint: 'Try again; if it happens again, tell support the time it occurred.',
  },
};

export const EN_VALIDATION_DETAIL: Readonly<Record<ValidationDetailCode, ProblemEntry>> = {
  'validation.field_not_allowed': EN_PROGRAM_ERROR,
  'validation.ubigeo_requires_pe': {
    message: 'The ubigeo is only provided in countries that use it as a code; today, Peru.',
    hint: 'Remove the ubigeo or choose the correct country.',
  },
  'validation.replaces_primary_requires_primary': {
    message: 'Only a primary identifier can replace the current primary.',
    hint: 'Check “Is primary” or uncheck “Replaces the current primary”.',
  },
  'validation.contact_channel_required': {
    message: 'Enter an email or a phone number: the contact needs at least one.',
  },
  'validation.email_invalid': {
    message: 'Enter an email in the form name@company.pe.',
  },
  'validation.phone_invalid': {
    message: 'Enter the phone number with the country code, for example +51 999 999 999.',
  },
  'validation.location_incomplete': { message: 'The location needs latitude and longitude together. Enter both or leave the location empty.' },
  'validation.location_invalid': {
    message: 'Check the location: latitude from -90 to 90, longitude from -180 to 180, up to six decimals, and radius from 10 to 5,000 meters.',
  },
  'validation.address_or_location': { message: 'An establishment has its own address or a registered site, not both.' },
  'validation.external_system_not_allowed': { message: 'The source system only applies to codes from another system.' },
  'validation.capacity_out_of_range': { message: 'The capacity ranges from 1 to 99 containers.' },
  'validation.too_many_systems': { message: 'A business unit uses at most 20 systems at a time.', hint: 'Remove some.' },
  'validation.valid_to_required': { message: 'Enter the end date: the Group company role has an end date.' },
  'validation.valid_to_after_current_valid_to': { message: 'The termination date cannot be later than the current end date.' },
  'validation.unknown_currency': { message: 'One of the currencies is no longer in the catalog or is repeated.', hint: 'Choose another currency.' },
  'validation.unknown_time_zone': { message: 'One of the time zones doesn’t exist or is repeated.', hint: 'Choose another time zone.' },
  'validation.unknown_locale': { message: 'The regional format isn’t valid.', hint: 'Enter the language and country, for example es-PE.' },
  'validation.origin_immutable': { message: 'The “From the suite” origin does not change, and a system does not become a suite system when edited.' },
  'validation.business_unit_codes_too_many': { message: 'You can filter by up to 10 business units at a time.', hint: 'Remove some.' },
  'validation.text_too_long': { message: 'A text exceeds the allowed length.' },
  'validation.valid_from_not_after_primary': {
    message: 'The start date must be later than that of the primary it replaces.',
    hint: 'Choose a later start date.',
  },
};

export const EN_NETWORK: ProblemText = {
  message: 'There is no connection to the server. Nothing was saved.',
  hint: 'Try again.',
  reload: false,
};

export const EN_UNEXPECTED: ProblemText = {
  message: 'We could not complete the action. Nothing was saved.',
  hint: 'Try again; if it happens again, tell support the time it occurred.',
  reload: false,
};

export function enThrottledText(retryAfterSeconds: number | null): ProblemText {
  return {
    message: 'There are too many requests right now. Nothing was saved.',
    hint: retryAfterSeconds === null ? 'Wait a few seconds and try again.' : `Wait ${String(retryAfterSeconds)} s and try again.`,
    reload: false,
  };
}
