namespace Mdm.Application.Geography.Places;

using Mdm.Application.Common;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Geography.Imports.Queries;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Geography.Places;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;

/// <summary>Los lugares, para registrarlos y cambiarlos.</summary>
public interface IGeoPlaceRepository
{
    /// <summary>
    /// Espera el turno de cambiar el árbol y lo conserva hasta que termina la petición: la ruta de un lugar sale de la de su padre, así que
    /// nadie puede mover o desactivar al padre mientras tanto. También lo espera el proceso que aplica las sucesiones.
    /// </summary>
    Task LockTreeAsync(CancellationToken ct);

    Task<GeoPlace?> GetAsync(Guid id, CancellationToken ct);

    Task<PlaceParent?> GetParentAsync(Guid id, CancellationToken ct);

    Task<PlaceUse> GetUseAsync(Guid id, CancellationToken ct);

    /// <summary>¿Es o fue de algún lugar?</summary>
    Task<bool> IsCodeTakenAsync(string schemeCode, string value, CancellationToken ct);

    /// <summary>El nivel siguiente al de ese lugar en la escalera de su país.</summary>
    Task<LevelFacts> GetNextLevelAsync(PlaceParent parent, CancellationToken ct);

    /// <summary>El esquema del código, si está activo, y el código que tiene en él <paramref name="parentId"/>.</summary>
    Task<NewCodeFacts> GetCodeFactsAsync(SuccessionCode code, Guid? parentId, CancellationToken ct);

    Task<SiblingFacts> GetSiblingsAsync(Guid parentId, string officialName, CancellationToken ct);

    Task<MoveFacts> GetMoveFactsAsync(Guid id, Guid newParentId, CancellationToken ct);

    /// <summary>Guarda con la unidad de trabajo del alcance; firma <paramref name="actor"/>.</summary>
    Task AddAsync(GeoPlace place, string actor, CancellationToken ct);

    Task UpdateAsync(GeoPlace place, string actor, CancellationToken ct);
}

/// <summary>Lo común de registrar y cambiar un lugar a mano.</summary>
internal sealed class GeoPlaceWriter(IGeoPlaceRepository places, ISourceCatalog sources, GeographyWriter writer)
{
    public IGeoPlaceRepository Places => places;

    /// <summary>Las fuentes existen (422), el lugar cumple sus reglas (422 o 409) y queda con su asiento. <paramref name="register"/> ya tiene el turno del árbol.</summary>
#pragma warning disable S107 // Las fuentes, el asiento, el alta y la cancelación.
    public async Task<Result<GeographyWritten>> RegisterAsync(
        IEnumerable<SourceCitation> cited, (string Action, string? Reason) entry, Func<Task<Result<GeoPlace>>> register, CancellationToken ct)
#pragma warning restore S107
    {
        var actor = writer.Actor();
        if (actor.IsFailure)
        {
            return GeographyWriter.Fail(actor.Error);
        }

        if (await CheckSourcesAsync(cited, ct).ConfigureAwait(false) is { } unknown)
        {
            return GeographyWriter.Fail(unknown);
        }

        await places.LockTreeAsync(ct).ConfigureAwait(false);
        var registered = await register().ConfigureAwait(false);
        if (registered.IsFailure)
        {
            return GeographyWriter.Fail(registered.Error);
        }

        var (place, who) = (registered.Value, actor.Value.GetValue());
        await places.AddAsync(place, who, ct).ConfigureAwait(false);
        return await writer.CommitAsync(new GeographyWritten(place.State.Id, place.Version), (entry.Action, who, entry.Reason), ct).ConfigureAwait(false);
    }

    /// <summary>El lugar existe (404), la versión coincide (412) y el lugar admite el cambio (422 o 409). Un cambio que no cambia nada no deja asiento ni evento.</summary>
#pragma warning disable S107 // Qué se cambia y con qué versión, qué asiento deja, el cambio y la cancelación.
    public async Task<Result<GeographyWritten>> ChangeAsync(
        (Guid Id, long Version) target, (string Action, string? Reason) entry, Func<GeoPlace, Task<Result>> change, CancellationToken ct)
#pragma warning restore S107
    {
        var actor = writer.Actor();
        if (actor.IsFailure)
        {
            return GeographyWriter.Fail(actor.Error);
        }

        await places.LockTreeAsync(ct).ConfigureAwait(false);
        var place = await places.GetAsync(target.Id, ct).ConfigureAwait(false);
        if (place is null || place.Version != target.Version)
        {
            return GeographyWriter.Fail(place is null ? DomainErrors.Geography.PlaceNotFound : ApplicationErrors.VersionMismatch);
        }

        var outcome = await change(place).ConfigureAwait(false);
        if (outcome.IsFailure)
        {
            return GeographyWriter.Fail(outcome.Error);
        }

        var written = new GeographyWritten(target.Id, place.Version);
        if (place.Version == place.PersistedVersion)
        {
            return Result<GeographyWritten>.Success(written);
        }

        var who = actor.Value.GetValue();
        await places.UpdateAsync(place, who, ct).ConfigureAwait(false);
        return await writer.CommitAsync(written, (entry.Action, who, entry.Reason), ct).ConfigureAwait(false);
    }

    /// <summary>El error de la primera fuente que no existe.</summary>
    public async Task<string?> CheckSourcesAsync(IEnumerable<SourceCitation> cited, CancellationToken ct)
    {
        foreach (var code in cited.Select(s => s.Code).Distinct(StringComparer.Ordinal))
        {
            if (!await sources.ExistsAsync(code, ct).ConfigureAwait(false))
            {
                return GeoImportErrors.SourceUnknown;
            }
        }

        return null;
    }
}

/// <summary>La forma de lo que llega (400).</summary>
internal static class PlaceForm
{
    public static string? CheckOfficialName(string? name) => PlaceNames.CheckName(name) is null ? null : PlaceErrors.OfficialNameInvalid;

    public static string? CheckSource(string? code, string? version) => string.IsNullOrWhiteSpace(code)
        ? GeoImportValidation.SourceCodeInvalid
        : SourceReference.Create(code, GeographyWriter.Clean(version)).FirstErrorCode();

    public static string? CheckRequiredReason(string? reason) =>
        GeographyWriter.Clean(reason) is null ? GeoImportValidation.ReasonRequired : GeographyWriter.CheckReason(reason);

    public static bool IsComplete(CodeRefDto? code) => code is not null && CheckCode(code) is null;

    public static string? CheckCode(CodeRefDto code)
    {
        if (string.IsNullOrWhiteSpace(code.SchemeCode))
        {
            return PlaceErrors.SchemeCodeRequired;
        }

        return string.IsNullOrWhiteSpace(code.Value) ? PlaceErrors.CodeValueRequired : null;
    }

    /// <summary>Solo con lo que se dio por bueno.</summary>
    public static SuccessionCode ReadCode(CodeRefDto code) => new(code.SchemeCode.Trim().ToUpperInvariant(), GeographyText.NormalizeCode(code.Value));

    public static SourceCitation ReadSource(string? code, string? version) => new(code!, GeographyWriter.Clean(version));

    public static string? First(IEnumerable<Func<string?>> rules) => rules.Select(rule => rule()).FirstOrDefault(error => error is not null);
}
