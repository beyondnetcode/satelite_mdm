namespace Mdm.Domain.Parties;

/// <summary>
/// Lo que una escritura hace con los sistemas de una asignación: quitar, conservar y añadir. Uno cuya instancia cambia se quita y se añade el
/// mismo día. Uno en uso que no cambia se conserva sin volver a mirar el catálogo, aunque ya no se pudiera añadir.
/// </summary>
internal sealed class SystemPlan
{
    private readonly PartyOperation _operation;
    private readonly AssignmentTerms _terms;
    private readonly Validity _validity;
    private readonly List<SystemUse> _result;
    private readonly List<SystemUse> _removed = [];
    private readonly List<SystemUse> _added = [];

    private SystemPlan(IReadOnlyList<SystemUse> current, (AssignmentTerms Terms, Validity Validity) wanted, PartyOperation operation)
    {
        (_terms, _validity) = wanted;
        // Uno ya quitado tampoco sobrevive a un «hasta» adelantado, igual que al terminar.
        _result = [.. current.Select(s => s.IsInUse || _validity.To is not { } last ? s : s.EndBy(last.AddDays(1)))];
        _operation = operation;
    }

    /// <summary>422, o nulo si el plan vale.</summary>
    public string? Error { get; private set; }

    public bool Adds => _added.Count > 0;

    public IReadOnlyList<SystemUse> Systems => _result;

    public static SystemPlan For(IReadOnlyList<SystemUse> current, (AssignmentTerms Terms, Validity Validity) wanted, PartyOperation operation)
    {
        var plan = new SystemPlan(current, wanted, operation);
        plan.Error = plan.Replace() ?? plan.CheckDates();
        return plan;
    }

    private string? Replace()
    {
        var inUse = _result.Where(s => s.IsInUse).ToList();
        var seen = new HashSet<Guid>();
        foreach (var wanted in _terms.Systems)
        {
            var system = _operation.Facts.Systems.GetValueOrDefault(wanted.SystemCode);
            var current = inUse.Find(s => s.SystemId == system?.Id);
            var kept = current is not null && current.InstanceCode == wanted.InstanceCode;
            if (!kept && AssignableSystem.Check(system, wanted.InstanceCode) is { } error)
            {
                return error;
            }

            if (!seen.Add(system!.Id))
            {
                return PartyBusinessUnitErrors.SystemDuplicate;
            }

            if (!kept)
            {
                Add(new SystemUse(Guid.NewGuid(), system.Id, wanted.InstanceCode, current is null ? AdditionDay(wanted) : Remove(current)));
            }
        }

        inUse.Where(s => !seen.Contains(s.SystemId)).ToList().ForEach(s => Remove(s));
        return null;
    }

    private DateOnly AdditionDay(NewSystemUse wanted) => wanted.AddedOn ?? Later(_operation.Today, _validity.From);

    private void Add(SystemUse use)
    {
        _added.Add(use);
        _result.Add(use);
    }

    private DateOnly Remove(SystemUse current)
    {
        var day = _terms.RemovedOn ?? Later(_operation.Today, current.AddedOn);
        var removed = current with { RemovedOn = day };
        _removed.Add(removed);
        _result[_result.IndexOf(current)] = removed;
        return day;
    }

    /// <summary><c>INV-PTY-33</c>: lo que queda en uso empieza dentro de la vigencia y lo que se quita no sobrevive a ella.</summary>
    private string? CheckDates()
    {
        var startsOutside = _result.Exists(s => s.IsInUse && !_validity.Includes(s.AddedOn));
        var endsOutside = _removed.Exists(s => s.RemovedOn < s.AddedOn || s.RemovedOn < _validity.From || s.RemovedOn > _validity.To?.AddDays(1));
        return startsOutside || endsOutside ? PartyBusinessUnitErrors.SystemDateOutsideAssignment : null;
    }

    private static DateOnly Later(DateOnly a, DateOnly b) => a >= b ? a : b;
}
