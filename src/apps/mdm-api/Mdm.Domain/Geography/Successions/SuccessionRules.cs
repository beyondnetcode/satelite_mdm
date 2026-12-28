using System.Text.RegularExpressions;
using Mdm.Domain.Kernel;

namespace Mdm.Domain.Geography.Successions;

/// <summary>Lo que hay que saber de un lugar para que participe.</summary>
public sealed record PlaceFacts(Guid Id, PlaceType Type, PlaceStatus Status, Guid CountryId)
{
    public int? Level { get; init; }

    public Guid? ParentId { get; init; }

    public DateOnly? ValidFrom { get; init; }

    /// <summary>Hijos que aún existen, activos o no.</summary>
    public bool HasChildren { get; init; }

    /// <summary>Algún hijo, aunque sea histórico: su ruta también cuelga de la de este lugar.</summary>
    public bool HasDescendants { get; init; }

    /// <summary>Participa en otra sucesión que no terminó.</summary>
    public bool IsInOpenSuccession { get; init; }

    /// <summary>Sus códigos vigentes, por esquema.</summary>
    public IReadOnlyDictionary<string, string> Codes { get; init; } = new Dictionary<string, string>();
}

/// <summary>Lo que el catálogo dice del código nuevo de un <c>Recoding</c>.</summary>
public sealed record CodeFacts(string ValuePattern, CodePrefixRule PrefixRule, bool IsTaken);

/// <summary>Los lugares que participan, con el padre nuevo si lo hay, y el esquema del código nuevo si existe.</summary>
public sealed record SuccessionFacts(IReadOnlyDictionary<Guid, PlaceFacts> Places, CodeFacts? Code)
{
    public PlaceFacts? Find(Guid? id) => id is { } known ? Places.GetValueOrDefault(known) : null;
}

/// <summary>
/// Reglas de una sucesión. Ninguna nombra un país ni un nivel: comparan los lugares entre sí. Entre los que quedan cuentan los sucesores y los
/// predecesores que continúan: en una fusión, el que absorbe es el único que queda y no se repite como sucesor.
/// </summary>
internal static class SuccessionRules
{
    /// <summary>¿Casan los participantes con el tipo?</summary>
    public static string? CheckShape(SuccessionState draft)
    {
        var all = draft.Participants;
        var isValid = all.Select(p => p.PlaceId).Distinct().Count() == all.Count
            && all.All(HasOnlyItsOwnData)
            && (draft.Type.HasSubject ? IsSubjectChange(draft.Type, all) : IsTerritoryChange(draft.Type, all));
        return isValid ? null : SuccessionErrors.ParticipantsInvalid;
    }

    /// <summary>¿Admiten los lugares el cambio? Vale al proponer, al aprobar y al aplicar.</summary>
    public static string? CheckPlaces(SuccessionState draft, SuccessionFacts facts)
    {
        var places = draft.Participants.Select(p => facts.Find(p.PlaceId)).ToList();
        if (places.Exists(p => p is null || p.Type != PlaceType.AdministrativeDivision) || places.DistinctBy(p => (p!.CountryId, p.Level)).Count() > 1)
        {
            return SuccessionErrors.ParticipantsInvalid;
        }

        if (places.Exists(p => p!.Status == PlaceStatus.Historical))
        {
            return DomainErrors.Geography.PlaceHistorical;
        }

        if (places.Exists(p => p!.IsInOpenSuccession))
        {
            return SuccessionErrors.PendingReview;
        }

        return draft.Type.HasSubject ? CheckSubject(draft.Participants[0], facts) : CheckEnding(draft, facts);
    }

    /// <summary>Lo mismo para uno solo: los demás pudieron cambiar ya.</summary>
    public static string? CheckParticipant(SuccessionState state, SuccessionParticipant participant, SuccessionFacts facts)
    {
        if (facts.Find(participant.PlaceId) is not { } place)
        {
            return SuccessionErrors.ParticipantsInvalid;
        }

        if (place.Status == PlaceStatus.Historical)
        {
            return DomainErrors.Geography.PlaceHistorical;
        }

        return state.Type.HasSubject ? CheckSubject(participant, facts) : CheckEnding(state with { Participants = [participant] }, facts);
    }

    public static string? CheckSuccessorsActive(SuccessionState state, SuccessionFacts facts) =>
        state.Participants.Where(p => p.IsResult).All(p => facts.Find(p.PlaceId) is { } place && place.Status == PlaceStatus.Active) ? null : SuccessionErrors.SuccessorNotActive;

    private static bool IsTerritoryChange(SuccessionType type, IReadOnlyList<SuccessionParticipant> all)
    {
        var predecessors = all.Where(p => p.Role == ParticipantRole.Predecessor).ToList();
        var results = all.Count(p => p.IsResult);
        if (all.Any(p => p.Role == ParticipantRole.Subject) || predecessors.Exists(p => p.Continues is null))
        {
            return false;
        }

        if (type == SuccessionType.Merge)
        {
            return predecessors.Count >= 2 && results == 1;
        }

        return type == SuccessionType.Split
            ? predecessors.Count == 1 && results >= 2
            : predecessors.Count >= 1 && predecessors.TrueForAll(p => p.Continues == true) && all.Count == predecessors.Count + 1;
    }

    private static bool IsSubjectChange(SuccessionType type, IReadOnlyList<SuccessionParticipant> all)
    {
        if (all is not [{ } subject] || subject.Role != ParticipantRole.Subject)
        {
            return false;
        }

        // Uno de los tres datos, el de su tipo, y solo ese.
        (SuccessionType Type, bool IsGiven)[] data =
        [
            (SuccessionType.Rename, subject.NewOfficialName is not null),
            (SuccessionType.Recoding, subject.NewCode is not null),
            (SuccessionType.Reassignment, subject.NewParentId is not null),
        ];
        return Array.TrueForAll(data, d => d.IsGiven == (d.Type == type));
    }

    private static bool HasOnlyItsOwnData(SuccessionParticipant p) =>
        (p.Role == ParticipantRole.Predecessor || p.Continues is null)
        && (p.Role == ParticipantRole.Subject || (p.NewParentId is null && p.NewCode is null && p.NewOfficialName is null));

    /// <summary>Un lugar que termina no puede dejar hijos colgando, ni terminar antes de empezar.</summary>
    private static string? CheckEnding(SuccessionState draft, SuccessionFacts facts)
    {
        var ending = draft.Participants.Where(p => p.Continues == false).Select(p => facts.Find(p.PlaceId)!).ToList();
        if (ending.Exists(p => p.HasChildren))
        {
            return SuccessionErrors.HasChildren;
        }

        return ending.Exists(p => p.ValidFrom >= draft.EffectiveOn) ? SuccessionErrors.ParticipantsInvalid : null;
    }

    private static string? CheckSubject(SuccessionParticipant subject, SuccessionFacts facts)
    {
        var place = facts.Find(subject.PlaceId)!;
        if (subject.NewParentId is not null)
        {
            return CheckNewParent(place, facts.Find(subject.NewParentId));
        }

        return subject.NewCode is null ? null : CheckNewCode(subject.NewCode, place, facts);
    }

    private static string? CheckNewParent(PlaceFacts place, PlaceFacts? parent)
    {
        if (parent is null)
        {
            return SuccessionErrors.ParentNotFound;
        }

        if (parent.CountryId != place.CountryId || parent.Level != place.Level - 1 || parent.Id == place.ParentId)
        {
            return SuccessionErrors.ParentLevelInvalid;
        }

        if (parent.Status != PlaceStatus.Active)
        {
            return SuccessionErrors.ParentInactive;
        }

        // La ruta de los hijos cambiaría, y eso toca más de un lugar.
        return place.HasDescendants ? SuccessionErrors.HasChildren : null;
    }

    private static string? CheckNewCode(SuccessionCode code, PlaceFacts place, SuccessionFacts facts)
    {
        if (facts.Code is not { } scheme || !place.Codes.TryGetValue(code.SchemeCode, out var current))
        {
            return SuccessionErrors.SchemeUnknown;
        }

        // El largo del código dice su nivel.
        if (code.Value.Length != current.Length
            || !Regex.IsMatch(code.Value, scheme.ValuePattern, RegexOptions.NonBacktracking | RegexOptions.CultureInvariant))
        {
            return SuccessionErrors.CodeInvalidFormat;
        }

        // El padre de una división de primer nivel es el país, que no tiene código en ese esquema.
        var parent = scheme.PrefixRule == CodePrefixRule.ParentValue ? facts.Find(place.ParentId)?.Codes.GetValueOrDefault(code.SchemeCode) : null;
        if (parent is not null && !code.Value.StartsWith(parent, StringComparison.Ordinal))
        {
            return SuccessionErrors.CodeHierarchyMismatch;
        }

        return scheme.IsTaken ? SuccessionErrors.CodeDuplicate : null;
    }
}
