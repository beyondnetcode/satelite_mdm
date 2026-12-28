namespace Mdm.Domain.Kernel;

/// <summary>Vigencia en fechas civiles, cerrada por los dos lados; sin «hasta» es indefinida.</summary>
public readonly record struct Validity(DateOnly From, DateOnly? To)
{
    public bool Includes(DateOnly day) => From <= day && (To is null || day <= To);

    public bool Overlaps(Validity other) => (other.To is null || From <= other.To) && (To is null || other.From <= To);
}
