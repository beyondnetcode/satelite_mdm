namespace Mdm.Application.Common;

/// <summary>Nombres estables de las acciones que registra la pista de auditoría.</summary>
public static class AuditActions
{
    public const string TenantCreated = "tenant.created";
    public const string TenantUpdated = "tenant.updated";
    public const string TenantSuspended = "tenant.suspended";
    public const string TenantActivated = "tenant.activated";
    public const string TenantArchived = "tenant.archived";
    public const string BranchAdded = "branch.added";
    public const string BranchUpdated = "branch.updated";
    public const string BranchDeactivated = "branch.deactivated";
    public const string BranchReactivated = "branch.reactivated";
    public const string BranchClosed = "branch.closed";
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
    public const string EstablishmentOpened = "establishment.opened";
    public const string EstablishmentChanged = "establishment.changed";
    public const string EstablishmentDeactivated = "establishment.deactivated";
    public const string EstablishmentReactivated = "establishment.reactivated";
    public const string EstablishmentClosed = "establishment.closed";
}
