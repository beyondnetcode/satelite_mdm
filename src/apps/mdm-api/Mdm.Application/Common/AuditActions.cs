namespace Mdm.Application.Common;

using Mdm.Domain.TaxCatalogs;

/// <summary>Nombres estables de las acciones que registra la pista de auditoría.</summary>
public static class AuditActions
{
    public const string CountrySettingsDeclared = "country_settings.declared";
    public const string CountrySettingsChanged = "country_settings.changed";
    public const string PartyRegistered = "party.registered";
    public const string PartyRenamed = "party.renamed";
    public const string PartySuspended = "party.suspended";
    public const string PartyActivated = "party.activated";
    public const string PartyArchived = "party.archived";
    public const string PartyIdentifierAdded = "party.identifier_added";
    public const string PartyIdentifierExpired = "party.identifier_expired";
    public const string PartyRoleAssigned = "party.role_assigned";
    public const string PartyRoleSuspended = "party.role_suspended";
    public const string PartyRoleActivated = "party.role_activated";
    public const string PartyRoleTerminated = "party.role_terminated";
    public const string PartyClassified = "party.classified";
    public const string PartyClassificationEnded = "party.classification_ended";
    public const string PartyBusinessUnitAssigned = "party.business_unit_assigned";
    public const string PartyBusinessUnitChanged = "party.business_unit_changed";
    public const string PartyBusinessUnitEnded = "party.business_unit_ended";
    public const string PartyRelationshipStarted = "party_relationship.started";
    public const string PartyRelationshipEnded = "party_relationship.ended";
    public const string ExternalReferenceLinked = "external_reference.linked";
    public const string ExternalReferenceUnlinked = "external_reference.unlinked";
    public const string RelationshipKindRulesChanged = "relationship_kind.role_rules_changed";
    public const string BusinessUnitRegistered = "business_unit.registered";
    public const string BusinessUnitChanged = "business_unit.changed";
    public const string BusinessUnitActivated = "business_unit.activated";
    public const string BusinessUnitDeactivated = "business_unit.deactivated";
    public const string TenantCompanyLinked = "tenant_company.linked";
    public const string TenantCompanyUnlinked = "tenant_company.unlinked";
    public const string EstablishmentOpened = "establishment.opened";
    public const string EstablishmentChanged = "establishment.changed";
    public const string EstablishmentDeactivated = "establishment.deactivated";
    public const string EstablishmentReactivated = "establishment.reactivated";
    public const string FillingSiteOpened = "filling_site.opened";
    public const string FillingSiteChanged = "filling_site.changed";
    public const string FillingSiteDeactivated = "filling_site.deactivated";
    public const string FillingSiteReactivated = "filling_site.reactivated";
    public const string FillingSiteClosed = "filling_site.closed";
    public const string FillingZoneAdded = "filling_zone.added";
    public const string FillingZoneChanged = "filling_zone.changed";
    public const string FillingZoneDeactivated = "filling_zone.deactivated";
    public const string FillingZoneReactivated = "filling_zone.reactivated";
    public const string LocationRegistered = "location.registered";
    public const string LocationChanged = "location.changed";
    public const string LocationActivated = "location.activated";
    public const string LocationDeactivated = "location.deactivated";
    public const string LocationIdentifierAdded = "location.identifier_added";
    public const string LocationIdentifierEnded = "location.identifier_ended";
    public const string ExternalSystemRegistered = "external_system.registered";
    public const string ExternalSystemChanged = "external_system.changed";
    public const string ExternalSystemActivated = "external_system.activated";
    public const string ExternalSystemDeactivated = "external_system.deactivated";
    public const string CurrencyRegistered = "currency.registered";
    public const string CurrencyChanged = "currency.changed";
    public const string CurrencyActivated = "currency.activated";
    public const string CurrencyDeactivated = "currency.deactivated";
    public const string UnitOfMeasureRegistered = "unit_of_measure.registered";
    public const string UnitOfMeasureChanged = "unit_of_measure.changed";
    public const string UnitOfMeasureActivated = "unit_of_measure.activated";
    public const string UnitOfMeasureDeactivated = "unit_of_measure.deactivated";
    public const string ServiceCategoryRegistered = "service_category.registered";
    public const string ServiceCategoryChanged = "service_category.changed";
    public const string ServiceCategoryActivated = "service_category.activated";
    public const string ServiceCategoryDeactivated = "service_category.deactivated";

    /// <summary>Lo que pasa a un código tributario. La acción lleva delante su catálogo: <c>detraction_code.changed</c>.</summary>
    public static class TaxCatalogSteps
    {
        public const string Registered = "registered";
        public const string Changed = "changed";
        public const string Activated = "activated";
        public const string Deactivated = "deactivated";
        public const string Verified = "verified";
    }

    public static string OfTaxCatalog(TaxCatalogKind kind, string step)
    {
        ArgumentNullException.ThrowIfNull(kind);
        return $"{kind.Errors.Prefix}.{step}";
    }

    public const string ServiceDrafted = "service.drafted";
    public const string ServiceChanged = "service.changed";
    public const string ServiceDiscarded = "service.discarded";
    public const string ServiceActivationRequested = "service.activation_requested";
    public const string ServiceActivationWithdrawn = "service.activation_withdrawn";
    public const string ServiceActivated = "service.activated";
    public const string ServiceActivationRejected = "service.activation_rejected";
    public const string ServiceBlocked = "service.blocked";
    public const string ServiceUnblocked = "service.unblocked";
    public const string ServiceDiscontinued = "service.discontinued";
    public const string ServiceUsageEnabled = "service.usage_enabled";
    public const string ServiceUsageChanged = "service.usage_changed";
    public const string ServiceUsageRemoved = "service.usage_removed";
    public const string ServiceUsageBlocked = "service.usage_blocked";
    public const string ServiceUsageUnblocked = "service.usage_unblocked";
    public const string ServiceTaxTreatmentAdded = "service.tax_treatment_added";
    public const string ServiceTaxTreatmentEnded = "service.tax_treatment_ended";
    public const string ServiceTaxTreatmentRemoved = "service.tax_treatment_removed";
    public const string ServiceUsageAssigned = "service.usage_assigned";
    public const string ServiceUsageAssignmentEnded = "service.usage_assignment_ended";
    public const string EstablishmentClosed = "establishment.closed";
    public const string GeoImportUploaded = "geo.import.uploaded";
    public const string GeoImportDecided = "geo.import.decided";
    public const string GeoImportApproved = "geo.import.approved";
    public const string GeoImportRejected = "geo.import.rejected";
    public const string GeoPlaceNameCorrected = "geo.place.name_corrected";
    public const string GeoPlaceNameAdded = "geo.place.name_added";
    public const string GeoPlaceNameExpired = "geo.place.name_expired";
    public const string GeoPlaceDeactivated = "geo.place.deactivated";
    public const string GeoPlaceReactivated = "geo.place.reactivated";
    public const string GeoPlaceRegistered = "geo.place.registered";
    public const string GeoPlaceMoved = "geo.place.moved";
    public const string GeoPlaceCodeAdded = "geo.place.code_added";
    public const string GeoCountryRegistered = "geo.country.registered";
    public const string GeoPortRegistered = "geo.trade_location.registered";
    public const string GeoPortChanged = "geo.trade_location.changed";
    public const string GeoSuccessionProposed = "geo.succession.proposed";
    public const string GeoSuccessionApproved = "geo.succession.approved";
    public const string GeoSuccessionRejected = "geo.succession.rejected";
    public const string GeoSuccessionRetried = "geo.succession.participant_retried";
    public const string GeoAddressReviewed = "geo.address_review.resolved";
    public const string GeoPostalZoneRegistered = "geo.postal_zone.registered";
    public const string GeoPostalZoneChanged = "geo.postal_zone.places_changed";
    public const string GeoPlacesRepublishRequested = "geo.place.republish_requested";
    public const string LocationsRepublishRequested = "location.republish_requested";
    public const string ServicesRepublishRequested = "service.republish_requested";
    public const string GeoPostalZoneExpired = "geo.postal_zone.expired";
}
