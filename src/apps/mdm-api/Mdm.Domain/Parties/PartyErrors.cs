namespace Mdm.Domain.Parties;

/// <summary>
/// Códigos de error del socio de negocio (API-MDM-002). Son contrato: se publican tal cual en <c>code</c>. Se añaden; no se renombran.
/// </summary>
public static class PartyErrors
{
    /// <summary>La Party, o la parte suya que nombra la ruta, no existe en el tenant.</summary>
    public const string NotFound = "party.not_found";

    /// <summary>El tenant no tiene empresa vinculada (404).</summary>
    public const string TenantCompanyNotFound = "tenant_company.not_found";

    /// <summary>Forma de la entrada (400).</summary>
    public static class Validation
    {
        public const string TypeInvalid = "validation.party_type_invalid";
        public const string LegalNameRequired = "validation.legal_name_required";
        public const string LegalNameTooLong = "validation.legal_name_too_long";
        public const string TradeNameTooLong = "validation.trade_name_too_long";
        public const string CountryCodeInvalid = "validation.country_code_invalid";
        public const string SchemeCodeRequired = "validation.scheme_code_required";
        public const string SchemeCodeTooLong = "validation.scheme_code_too_long";
        public const string IdentifierValueRequired = "validation.identifier_value_required";
        public const string IdentifierValueTooLong = "validation.identifier_value_too_long";
        public const string RoleTypeCodeRequired = "validation.role_type_code_required";
        public const string RoleTypeCodeTooLong = "validation.role_type_code_too_long";
        public const string RolesTooMany = "validation.roles_too_many";
        public const string DateInvalid = "validation.date_invalid";
        public const string ValidToBeforeValidFrom = DomainErrors.Validation.ValidToBeforeValidFrom;
        public const string ValidToAfterCurrentValidTo = "validation.valid_to_after_current_valid_to";
        public const string ReplacesPrimaryRequiresPrimary = "validation.replaces_primary_requires_primary";
        public const string ValidFromNotAfterPrimary = "validation.valid_from_not_after_primary";
        public const string ClassificationValueRequired = "validation.classification_value_required";
        public const string ClassificationValueTooLong = "validation.classification_value_too_long";
        public const string KindCodeRequired = "validation.kind_code_required";
        public const string KindCodeTooLong = "validation.kind_code_too_long";
        public const string TaxEstablishmentCodeInvalid = "validation.tax_establishment_code_invalid";
        public const string LocationIdInvalid = "validation.location_id_invalid";
        public const string AddressOrLocation = "validation.address_or_location";
        public const string AddressRequired = "validation.address_required";
        public const string UbigeoInvalid = "validation.ubigeo_invalid";
        public const string UbigeoRequiresPe = "validation.ubigeo_requires_pe";
        public const string ProvinceRequiresPlace = "validation.province_requires_place";
        public const string PurposeCodeInvalid = "validation.purpose_code_invalid";
        public const string PurposesDuplicate = "validation.purposes_duplicate";
    }

    // 422: un catálogo o una regla sin estado no admite el valor.
    public const string PersonNotSupported = "party.person_not_supported";

    /// <summary>La ubicación de la Party es territorio propio de la Party; MDM aún no la guarda (G-741).</summary>
    public const string LocationNotSupported = "party.location_not_supported";
    public const string SchemeUnknown = "party.identifier.scheme_unknown";
    public const string SchemeNotAllowed = "party.identifier.scheme_not_allowed";
    public const string IdentifierFormat = "party.identifier.invalid_format";
    public const string IdentifierCheckDigit = "party.identifier.check_digit_invalid";
    public const string RoleTypeUnknown = "party.role.type_unknown";
    public const string RoleTypeNotAllowed = "party.role.type_not_allowed";
    public const string RoleCompanyInvalid = "party.role.company_invalid";
    public const string RoleCompanyNotAllowed = "party.role.company_not_allowed";
    public const string ClassificationSchemeUnknown = "party.classification.scheme_unknown";
    public const string ClassificationValueUnknown = "party.classification.value_unknown";
    public const string EstablishmentKindUnknown = "establishment.kind_unknown";
    public const string EstablishmentKindNotSupported = "establishment.kind_not_supported";


    /// <summary>La ubicación no existe en el tenant.</summary>
    public const string EstablishmentLocationNotFound = "establishment.location_not_found";
    public const string EstablishmentLocationNotUsable = "establishment.location_not_usable";
    public const string EstablishmentLocationWithoutAddress = "establishment.location_without_address";

    /// <summary>La sede ya tiene ubicación: su dirección se corrige allí.</summary>
    public const string EstablishmentLocationRequired = "establishment.location_required";

    /// <summary>El socio elegido como empresa del tenant no existe en él.</summary>
    public const string TenantCompanyPartyNotFound = "tenant_company.party_not_found";

    /// <summary>No es una organización activa con el rol de empresa del grupo vigente.</summary>
    public const string TenantCompanyPartyNotEligible = "tenant_company.party_not_eligible";

    // 409: el estado de la Party no lo permite.
    public const string CodeNotUnique = "party.code_not_unique";
    public const string Archived = "party.archived";
    public const string Merged = "party.merged";
    public const string AlreadyActive = "party.already_active";
    public const string AlreadySuspended = "party.already_suspended";
    public const string NotActive = "party.not_active";
    public const string IdentifierDuplicate = "party.identifier.duplicate";
    public const string PrimaryExists = "party.identifier.primary_exists";
    public const string PrimaryRequired = "party.identifier.primary_required";
    public const string FiscalRequired = "party.identifier.fiscal_required";
    public const string IdentifierAlreadyExpired = "party.identifier.already_expired";
    public const string RoleFiscalRequired = "party.role.fiscal_identifier_required";
    public const string RoleOverlap = "party.role.overlap";
    public const string RoleAlreadyActive = "party.role.already_active";
    public const string RoleAlreadySuspended = "party.role.already_suspended";
    public const string RoleTerminated = "party.role.terminated";
    public const string RoleTypeInactive = "party_role_type.inactive";
    public const string ClassificationOverlap = "party.classification.overlap";
    public const string ClassificationAlreadyEnded = "party.classification.already_ended";
    public const string EstablishmentCodeNotUnique = "establishment.code_not_unique";
    public const string PrincipalExists = "establishment.principal_exists";
    public const string PurposeDefaultExists = "establishment.purpose_default_exists";
    public const string EstablishmentAlreadyActive = "establishment.already_active";
    public const string EstablishmentAlreadyInactive = "establishment.already_inactive";
    public const string EstablishmentClosed = "establishment.closed";
}
