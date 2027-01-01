namespace Mdm.Domain.Regional;

/// <summary>Estado de una moneda. No se borra: se desactiva.</summary>
public sealed class CurrencyStatus : DomainEnumeration
{
    public static readonly CurrencyStatus Active = new(1, nameof(Active));
    public static readonly CurrencyStatus Inactive = new(2, nameof(Inactive));

    private CurrencyStatus(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Datos editables de una moneda. Sin decimales, no son cero: faltan.</summary>
public sealed record CurrencyData(string? NumericCode, string? Name, int? MinorUnits);

/// <summary>Foto persistida de una moneda.</summary>
public sealed record CurrencySnapshot(Guid Id, string Code, CurrencyData Data, CurrencyStatus Status)
{
    public required AuditProps Audit { get; init; }

    public required long Version { get; init; }
}

/// <summary>Estado de la moneda, inmutable: cada cambio produce una copia. El código no cambia nunca.</summary>
public sealed record CurrencyProps : IProps
{
    public required Guid Id { get; init; }

    public required CurrencyCode Code { get; init; }

    public required CurrencyNumericCode NumericCode { get; init; }

    public required Name Name { get; init; }

    public required MinorUnits MinorUnits { get; init; }

    public required CurrencyStatus Status { get; init; }

    public required AuditValueObject Audit { get; init; }

    object ICloneable.Clone() => this with { };

    internal static CurrencyProps From(CurrencySnapshot snapshot) => new()
    {
        Id = snapshot.Id,
        Code = CurrencyCode.Create(snapshot.Code),
        NumericCode = CurrencyNumericCode.Create(snapshot.Data.NumericCode),
        Name = Name.Create(snapshot.Data.Name),
        MinorUnits = MinorUnits.Create(snapshot.Data.MinorUnits),
        Status = snapshot.Status,
        Audit = AuditValueObject.Load(snapshot.Audit),
    };
}
