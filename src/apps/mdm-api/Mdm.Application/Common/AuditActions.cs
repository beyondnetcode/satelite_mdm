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
}
