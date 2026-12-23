namespace Mdm.Domain.Geography;

/// <summary>
/// Sistema de medidas de uso corriente (D-068). El nombre es el literal del contrato. Los identificadores se
/// persisten: se añaden, no se renumeran.
/// </summary>
public sealed class MeasurementSystem : DomainEnumeration
{
    public static readonly MeasurementSystem Metric = new(1, "metric");
    public static readonly MeasurementSystem Imperial = new(2, "imperial");

    private MeasurementSystem(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Reloj de 24 o de 12 horas, con el literal de Unicode CLDR que usa el contrato.</summary>
public sealed class ClockCycle : DomainEnumeration
{
    public static readonly ClockCycle H23 = new(1, "h23");
    public static readonly ClockCycle H12 = new(2, "h12");

    private ClockCycle(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Magnitud que mide una unidad. Solo se convierte entre unidades de la misma.</summary>
public sealed class UnitDimension : DomainEnumeration
{
    public static readonly UnitDimension Mass = new(1, "mass");
    public static readonly UnitDimension Volume = new(2, "volume");
    public static readonly UnitDimension Length = new(3, "length");
    public static readonly UnitDimension Time = new(4, "time");
    public static readonly UnitDimension Count = new(5, "count");

    private UnitDimension(int id, string name) : base(id, name)
    {
    }
}
