using Mdm.Domain.Parties;

namespace Mdm.Domain.Services;

/// <content>Con qué empresas y unidades de negocio se usa cada uso (S-26 y S-27). Las escribe siempre quien aprueba.</content>
public sealed partial class Service
{
    /// <summary>S-26: la unidad existe, se ofrece y la empresa la tiene asignada el día en que empieza.</summary>
    public Result<Guid> AddAssignment(UsageKind kind, NewUsageAssignment data, ServiceOperation operation)
    {
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(operation);
        var added = new UsageAssignment(Guid.NewGuid(), data.Target, AssignmentStatus.Active, data.Validity)
        {
            CreatedAt = operation.Now,
            CreatedBy = operation.Actor.GetValue(),
        };
        var written = ChangeUsage(
            kind,
            operation,
            usage => UsageAssignmentTerms.Create(data).FirstErrorCode()
                ?? CheckKnown(operation.CompanyUnit)
                ?? CheckEditable()
                ?? (operation.CompanyUnit.UnitIsActive == true ? null : ServiceErrors.AssignmentUnitInactive)
                ?? (usage.Assignments.Any(a => a.Clashes(data)) ? ServiceErrors.AssignmentOverlap : null),
            usage => (usage with { Assignments = [.. usage.Assignments, added] }, [Event(ServiceEventTypes.AssignmentAdded, new() { Usage = kind })]));
        return written.IsFailure ? Result<Guid>.Failure(written) : Result<Guid>.Success(added.Id);
    }

    /// <summary>
    /// S-27: la termina, sin vuelta atrás. Se admite con el uso o el servicio bloqueados y con la activación pedida; no en un servicio terminal.
    /// </summary>
    public Result EndAssignment(AssignmentRef target, AssignmentEnd end, ServiceOperation operation)
    {
        ArgumentNullException.ThrowIfNull(target);
        ArgumentNullException.ThrowIfNull(end);
        ArgumentNullException.ThrowIfNull(operation);
        if (FindUsage(target.Kind)?.FindAssignment(target.AssignmentId) is not { } assignment)
        {
            return Result.Failure(ServiceErrors.NotFound);
        }

        var ended = assignment.End(
            end.ValidTo ?? AssignmentPeriod.EndOn(assignment.Validity, operation.Today),
            new UsageAssignmentClosure(operation.Now, operation.Actor.GetValue(), end.Reason));
        return ChangeUsage(
            target.Kind,
            operation,
            _ => AssignmentPeriod.CheckEndDate(assignment.Validity, end.ValidTo)
                ?? CheckNotTerminal()
                ?? (CanTransitionTo(assignment.Status, AssignmentStatus.Ended) ? null : ServiceErrors.AssignmentAlreadyEnded),
            usage => (
                usage with { Assignments = [.. usage.Assignments.Select(a => a == assignment ? ended : a)] },
                [Event(ServiceEventTypes.AssignmentEnded, new() { Usage = target.Kind, Reason = end.Reason })]));
    }

    /// <summary>422: la empresa y la unidad existen, y una tiene asignada la otra.</summary>
    private static string? CheckKnown(CompanyUnitFacts facts)
    {
        if (!facts.CompanyExists)
        {
            return ServiceErrors.AssignmentPartyUnknown;
        }

        if (facts.UnitIsActive is null)
        {
            return ServiceErrors.AssignmentUnitUnknown;
        }

        return facts.IsAssigned ? null : ServiceErrors.AssignmentUnitNotAssigned;
    }
}
