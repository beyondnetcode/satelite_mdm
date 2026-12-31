namespace Mdm.Domain.Parties;

/// <summary>
/// Qué socio de negocio es la propia empresa del tenant (D-080). Como mucho uno, y puede no haber ninguno.
///
/// <para><b>No es el dueño.</b> El <c>TenantId</c> de una Party dice qué tenant la registró; esto, cuál de ellas es él.</para>
///
/// <para><b>Se comprueba al vincular.</b> Si después el socio se suspende o termina su rol, el vínculo se conserva y la lectura avisa
/// (<see cref="Party.IsCurrentCompany"/>): cambiar un rol no falla ni borra nada por su causa.</para>
/// </summary>
public sealed class TenantCompany : AggregateRoot<TenantCompany, TenantCompanyProps>
{
    private TenantCompany(Guid partyId, long version, AuditValueObject audit)
        : base(new TenantCompanyProps { PartyId = partyId, Audit = audit })
    {
        Version = version;
        PersistedVersion = version;
    }

    public Guid PartyId => Props.PartyId;

    /// <summary>Oculta la de la shell, que es <c>int</c>: la columna es <c>bigint</c>. Es su <c>ETag</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>Versión con la que se leyó: el valor esperado de la concurrencia optimista.</summary>
    public long PersistedVersion { get; }

    public AuditProps Audit => Props.Audit.GetValue();

    public static TenantCompany Load(Guid partyId, long version, AuditProps audit) => new(partyId, version, AuditValueObject.Load(audit));

    /// <summary>
    /// Vincula a un tenant sin empresa. La versión empieza en los milisegundos de <paramref name="now"/> y no en 1: quitar el vínculo
    /// borra su fila, y al crearlo de nuevo un <c>ETag</c> del anterior no debe volver a valer.
    /// </summary>
#pragma warning disable S107 // Un primer vínculo son cuatro piezas: con quién, en qué día civil, en qué instante y quién lo hace.
    public static Result<TenantCompany> Link(Party? party, DateOnly day, DateTimeOffset now, ActorId actor)
#pragma warning restore S107
    {
        ArgumentNullException.ThrowIfNull(actor);
        if ((actor.FirstErrorCode() ?? Check(party, day)) is { } error)
        {
            return Result<TenantCompany>.Failure(error);
        }

        var company = new TenantCompany(party!.PartyId, now.ToUnixTimeMilliseconds(), AuditValueObject.Create(actor.GetValue()));
        return company.IsValid() ? Result<TenantCompany>.Success(company) : Result<TenantCompany>.Failure(company.BrokenRules.FirstErrorCode());
    }

    /// <summary>Cambia de empresa. Pedir la que ya tiene también se comprueba.</summary>
    public Result Change(Party? party, DateOnly day, ActorId actor)
    {
        ArgumentNullException.ThrowIfNull(actor);
        if ((actor.FirstErrorCode() ?? Check(party, day)) is { } error)
        {
            return Result.Failure(error);
        }

        SetProps(Props with { PartyId = party!.PartyId });
        Version++;
        Props.Audit.Update(actor.GetValue());
        TrackingState.MarkAsDirty();
        return Result.Success();
    }

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new TenantCompanyValidator(this));
    }

    private static string? Check(Party? party, DateOnly day)
    {
        if (party is null)
        {
            return PartyErrors.TenantCompanyPartyNotFound;
        }

        return party.IsCurrentCompany(day) ? null : PartyErrors.TenantCompanyPartyNotEligible;
    }
}
