using System.Text.RegularExpressions;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;

namespace Mdm.Domain.Geography.Places;

/// <summary>
/// Un lugar que una persona registra o corrige (D-117). Es de la plataforma: hay uno para toda la suite (D-069). Sus nombres se cambian en
/// <see cref="PlaceNames"/>, y lo que cambia por ley, en una sucesión.
///
/// <para><b>Nada se borra.</b> Un lugar que sobra se desactiva: lo conservan las ubicaciones y las sedes que lo usan.</para>
/// </summary>
public sealed partial class GeoPlace : AggregateRoot<GeoPlace, GeoPlaceProps>
{
    /// <summary>El idioma de los nombres de UNECE, que no lo dice. Una importación posterior corrige ese nombre en vez de añadir otro.</summary>
    public const string UndeterminedLanguage = "und";

    /// <summary>Reversible, salvo lo que dejó de existir por ley.</summary>
    private static readonly Dictionary<object, List<object>> Transitions = new()
    {
        [PlaceStatus.Active] = [PlaceStatus.Inactive],
        [PlaceStatus.Inactive] = [PlaceStatus.Active],
        [PlaceStatus.Historical] = [],
    };

    private GeoPlace(GeoPlaceState state)
        : base(new GeoPlaceProps(state))
    {
        SetId(state.Id.ToString());
        Version = state.Version;
        PersistedVersion = state.Version;
        DefineValidTransitions(Transitions);
    }

    /// <summary>Lo que se guarda.</summary>
    public GeoPlaceState State => Props.State with { Version = Version };

    public PlaceStatus Status => Props.State.Status;

    /// <summary>Oculta la de la shell, que es <c>int</c>: la columna es <c>bigint</c>. Es su <c>ETag</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>La versión con la que se leyó: la que debe seguir en la base al guardar.</summary>
    public long PersistedVersion { get; }

    public static GeoPlace Load(GeoPlaceState state)
    {
        ArgumentNullException.ThrowIfNull(state);
        return new GeoPlace(state);
    }

    /// <summary>
    /// Un puerto que UNECE aún no publica: cuelga del país o de una de sus divisiones. Que el código esté libre lo comprueba quien lo guarda.
    /// Sin fecha de inicio: nadie dijo desde cuándo existe.
    /// </summary>
    public static Result<GeoPlace> RegisterPort(NewPort port, PlaceParent? parent)
    {
        ArgumentNullException.ThrowIfNull(port);
        if ((TradeAttributes.Create(port.Trade).FirstErrorCode() ?? CheckPort(port, parent) ?? CheckParentState(parent!)) is { } error)
        {
            return Result<GeoPlace>.Failure(error);
        }

        List<PlaceNameEntry> names = [NameOf(port.OfficialName, PlaceNameKind.Official, port.Source) with { IsPreferred = true }];
        if (port.PlainName is not null)
        {
            names.Add(NameOf(port.PlainName, PlaceNameKind.Transliterated, port.Source));
        }

        return Result<GeoPlace>.Success(new GeoPlace(new GeoPlaceState(Guid.NewGuid(), PlaceType.TradeLocation, PlaceStatus.Active, 1)
        {
            CountryId = parent!.CountryId,
            ParentId = parent.Id,
            PathSegment = port.UnLocode,
            Path = $"{parent.Path}/{port.UnLocode}",
            OfficialName = port.OfficialName,
            Names = names,
            Codes = [new PlaceCodeEntry(Guid.NewGuid(), UnLocode.Scheme, port.UnLocode) { Source = port.Source }],
            Trade = port.Trade,
            Point = port.Point,
        }));
    }

    /// <summary>Reemplaza los atributos de un puerto. Sin fecha del estado, conserva la que tenía. Repetir los mismos no cambia nada.</summary>
    public Result ChangeTrade(TradeData data)
    {
        ArgumentNullException.ThrowIfNull(data);
        if ((TradeAttributes.Create(data).FirstErrorCode() ?? CheckTrade(data)) is { } error)
        {
            return Result.Failure(error);
        }

        var next = data with { StatusDate = data.StatusDate ?? Props.State.Trade!.StatusDate };
        if (!next.IsSameAs(Props.State.Trade!))
        {
            Change(Props.State with { Trade = next });
        }

        return Result.Success();
    }

    /// <summary>Deja de ofrecerse. No se puede si algún lugar activo cuelga de él o si una sucesión sin terminar cuenta con él.</summary>
    public Result Deactivate(PlaceUse use)
    {
        ArgumentNullException.ThrowIfNull(use);
        if (!CanTransitionTo(Status, PlaceStatus.Inactive))
        {
            return Result.Failure(Status == PlaceStatus.Historical ? DomainErrors.Geography.PlaceHistorical : PlaceErrors.AlreadyInactive);
        }

        if (use.IsInOpenSuccession || use.HasActiveChildren)
        {
            return Result.Failure(use.IsInOpenSuccession ? SuccessionErrors.PendingReview : SuccessionErrors.HasChildren);
        }

        Change(Props.State with { Status = PlaceStatus.Inactive });
        return Result.Success();
    }

    /// <summary>Vuelve a ofrecerse, si aquello de lo que cuelga también se ofrece. El país no cuelga de nada.</summary>
    public Result Reactivate(PlaceParent? parent)
    {
        if (!CanTransitionTo(Status, PlaceStatus.Active))
        {
            return Result.Failure(Status == PlaceStatus.Historical ? DomainErrors.Geography.PlaceHistorical : PlaceErrors.AlreadyActive);
        }

        if (parent is not null && parent.Status != PlaceStatus.Active)
        {
            return Result.Failure(SuccessionErrors.ParentInactive);
        }

        Change(Props.State with { Status = PlaceStatus.Active });
        return Result.Success();
    }

    private static PlaceNameEntry NameOf(string name, PlaceNameKind kind, SourceCitation source) =>
        new(Guid.NewGuid(), name, UndeterminedLanguage, kind) { SourceCode = source.Code, SourceVersion = source.Version };

    /// <summary>Lo que no admite el valor.</summary>
    private static string? CheckPort(NewPort port, PlaceParent? parent)
    {
        if (!UnLocodeShape().IsMatch(port.UnLocode))
        {
            return SuccessionErrors.CodeInvalidFormat;
        }

        if (parent is null)
        {
            return SuccessionErrors.ParentNotFound;
        }

        if (parent.Type != PlaceType.Country && parent.Type != PlaceType.AdministrativeDivision)
        {
            return SuccessionErrors.ParentLevelInvalid;
        }

        if (!port.UnLocode.StartsWith(parent.CountryCode, StringComparison.Ordinal))
        {
            return PlaceErrors.CountryMismatch;
        }

        return CheckFunctions(port.Trade);
    }

    /// <summary>Lo que choca con el estado del lugar del que va a colgar.</summary>
    private static string? CheckParentState(PlaceParent parent)
    {
        if (parent.Status != PlaceStatus.Active)
        {
            return parent.Status == PlaceStatus.Historical ? DomainErrors.Geography.PlaceHistorical : SuccessionErrors.ParentInactive;
        }

        return parent.IsEnding ? SuccessionErrors.PendingReview : null;
    }

    private static string? CheckFunctions(TradeData data) => data.Functions.Contains(TradeFunction.BorderCrossing) ? PlaceErrors.FunctionDeprecated : null;

    private string? CheckTrade(TradeData data)
    {
        if (Props.State.Trade is null)
        {
            return DomainErrors.Geography.NotTradeLocation;
        }

        return CheckFunctions(data) ?? (Status == PlaceStatus.Historical ? DomainErrors.Geography.PlaceHistorical : null);
    }

    private void Change(GeoPlaceState next)
    {
        SetProps(new GeoPlaceProps(next));
        Version++;
        TrackingState.MarkAsDirty();
    }

    [GeneratedRegex("^[A-Z]{2}[A-Z2-9]{3}\\z", RegexOptions.CultureInvariant, matchTimeoutMilliseconds: 100)]
    private static partial Regex UnLocodeShape();
}
