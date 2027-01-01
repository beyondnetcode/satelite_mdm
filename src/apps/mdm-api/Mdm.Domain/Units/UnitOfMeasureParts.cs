using System.Globalization;
using System.Text.RegularExpressions;
using Mdm.Domain.Regional;

namespace Mdm.Domain.Units;

/// <summary>Estado de una unidad. No se borra: se desactiva.</summary>
public sealed class UnitStatus : DomainEnumeration
{
    public static readonly UnitStatus Active = new(1, nameof(Active));
    public static readonly UnitStatus Inactive = new(2, nameof(Inactive));

    private UnitStatus(int id, string name) : base(id, name)
    {
    }

    public static UnitStatus Of(bool isActive) => isActive ? Active : Inactive;
}

/// <summary>Su código en el catálogo tributario de un país; en Perú, el 03 de SUNAT.</summary>
public sealed record UnitTaxCode(string CountryCode, string Code);

/// <summary>Cuánto vale la unidad en la de referencia de su magnitud, por su código UN/ECE Rec. 20. Sin factor, no llegó o no es un decimal.</summary>
public sealed partial record UnitConversion(string ReferenceUnEce20Code, decimal? Factor)
{
    /// <summary>La de referencia de cada magnitud; nula si no se convierte: un viaje y un contenedor se cuentan, pero uno no son tantos del otro.</summary>
    public static string? ReferenceOf(UnitDimension? dimension) => dimension?.Name switch
    {
        "mass" => "KGM",
        "volume" => "MTQ",
        "length" => "MTR",
        "time" => "SEC",
        _ => null,
    };

    /// <summary>Lee el decimal exacto, que viaja como texto; nulo si no cabe entero en la columna, para no redondearlo en silencio.</summary>
    public static decimal? ParseFactor(string? value) =>
        value is not null && Exact().IsMatch(value) ? decimal.Parse(value, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture) : null;

    /// <summary>Los 13 enteros y los 15 decimales de <c>decimal(28,15)</c>.</summary>
    [GeneratedRegex(@"\A[0-9]{1,13}(\.[0-9]{1,15})?\z", RegexOptions.None, matchTimeoutMilliseconds: 100)]
    private static partial Regex Exact();
}

/// <summary>Datos editables de una unidad.</summary>
public sealed record UnitOfMeasureData(string Name)
{
    /// <summary>Código UN/ECE Rec. 20, si lo tiene.</summary>
    public string? UnEce20Code { get; init; }

    public IReadOnlyList<UnitTaxCode> TaxCodes { get; init; } = [];

    /// <summary>Nula si no se sabe qué mide; entonces no se convierte.</summary>
    public UnitDimension? Dimension { get; init; }

    /// <summary>Nulo si no es de ninguno: una hora, un contenedor.</summary>
    public MeasurementSystem? MeasurementSystem { get; init; }

    public UnitConversion? Conversion { get; init; }
}

/// <summary>Lo que se pide al dar de alta una unidad, con el estado en el que nace.</summary>
public sealed record NewUnitOfMeasure(UnitCode Code, UnitOfMeasureData Data, UnitStatus Status);

/// <summary>Foto persistida de una unidad.</summary>
public sealed record UnitOfMeasureSnapshot(Guid Id, string Code, UnitOfMeasureData Data, UnitStatus Status)
{
    public required AuditProps Audit { get; init; }

    public required long Version { get; init; }
}

/// <summary>Estado de la unidad, inmutable: cada cambio produce una copia. El código no cambia nunca.</summary>
public sealed record UnitOfMeasureProps : IProps
{
    public required Guid Id { get; init; }

    public required UnitCode Code { get; init; }

    public required UnitDetails Details { get; init; }

    public required UnitStatus Status { get; init; }

    public required AuditValueObject Audit { get; init; }

    object ICloneable.Clone() => this with { };

    internal static UnitOfMeasureProps From(UnitOfMeasureSnapshot snapshot) => new()
    {
        Id = snapshot.Id,
        Code = UnitCode.Create(snapshot.Code),
        Details = UnitDetails.Create(snapshot.Data),
        Status = snapshot.Status,
        Audit = AuditValueObject.Load(snapshot.Audit),
    };
}
