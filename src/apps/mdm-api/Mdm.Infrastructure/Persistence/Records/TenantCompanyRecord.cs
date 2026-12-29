namespace Mdm.Infrastructure.Persistence.Records;

/// <summary>
/// Fila de <c>mdm.TenantCompanies</c> (D-080): qué Party es la empresa del tenant. Va aparte de <c>mdm.tenant</c>, que solo escribe el
/// consumidor de SSM. Un tenant sin empresa no tiene fila.
/// </summary>
public sealed class TenantCompanyRecord : AuditedRecord, ITenantOwnedRecord
{
    public Guid TenantId { get; set; }

    public Guid PartyId { get; set; }

    public long Version { get; set; }
}
