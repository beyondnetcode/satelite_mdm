namespace Mdm.Application.Common;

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
    public const string TenantCompanyLinked = "tenant_company.linked";
    public const string TenantCompanyUnlinked = "tenant_company.unlinked";
    public const string EstablishmentOpened = "establishment.opened";
    public const string EstablishmentChanged = "establishment.changed";
    public const string EstablishmentDeactivated = "establishment.deactivated";
    public const string EstablishmentReactivated = "establishment.reactivated";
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
    public const string EstablishmentClosed = "establishment.closed";
    public const string GeoImportUploaded = "geo.import.uploaded";
    public const string GeoImportDecided = "geo.import.decided";
    public const string GeoImportApproved = "geo.import.approved";
    public const string GeoImportRejected = "geo.import.rejected";
    public const string GeoPlaceNameCorrected = "geo.place.name_corrected";
    public const string GeoPlaceNameAdded = "geo.place.name_added";
    public const string GeoPlaceNameExpired = "geo.place.name_expired";
    public const string GeoSuccessionProposed = "geo.succession.proposed";
    public const string GeoSuccessionApproved = "geo.succession.approved";
    public const string GeoSuccessionRejected = "geo.succession.rejected";
    public const string GeoSuccessionRetried = "geo.succession.participant_retried";
    public const string GeoAddressReviewed = "geo.address_review.resolved";
    public const string GeoPostalZoneRegistered = "geo.postal_zone.registered";
    public const string GeoPostalZoneChanged = "geo.postal_zone.places_changed";
    public const string GeoPlacesRepublishRequested = "geo.place.republish_requested";
    public const string LocationsRepublishRequested = "location.republish_requested";
    public const string GeoPostalZoneExpired = "geo.postal_zone.expired";
}
