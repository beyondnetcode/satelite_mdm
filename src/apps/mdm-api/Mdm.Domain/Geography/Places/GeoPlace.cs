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
        if ((TradeAttributes.Create(port.Trade).FirstErrorCode() ?? CheckPort(port, parent) ?? PlaceRules.CheckParentState(parent!)) is { } error)
        {
            return Result<GeoPlace>.Failure(error);
        }

        var data = new NewPlace(port.OfficialName, UndeterminedLanguage) { Source = port.Source };
        List<PlaceNameEntry> names = [OfficialNameOf(data)];
        if (port.PlainName is not null)
        {
            names.Add(NameOf((port.PlainName, UndeterminedLanguage), PlaceNameKind.Transliterated, port.Source));
        }

        return Result<GeoPlace>.Success(new GeoPlace(Under(parent!, (PlaceType.TradeLocation, port.UnLocode), data) with
        {
            Names = names,
            Codes = [CodeOf(UnLocode.Scheme, port.UnLocode, data)],
            Trade = port.Trade,
            Point = port.Point,
        }));
    }

    /// <summary>Un país, sin divisiones ni formato de dirección: nace con sus tres códigos. Que estén libres lo comprueba quien lo guarda.</summary>
    public static GeoPlace RegisterCountry(NewCountry country)
    {
        ArgumentNullException.ThrowIfNull(country);
        var (id, data) = (Guid.NewGuid(), country.Place);
        List<PlaceNameEntry> names = [OfficialNameOf(data)];
        if (country.EnglishName is not null && GeographyText.NormalizeName(country.EnglishName) != GeographyText.NormalizeName(data.OfficialName))
        {
            names.Add(NameOf((country.EnglishName, "en"), PlaceNameKind.Alternative, data.Source) with { ValidFrom = data.ValidFrom });
        }

        return new GeoPlace(new GeoPlaceState(id, PlaceType.Country, PlaceStatus.Active, 1)
        {
            CountryId = id,
            Level = 0,
            PathSegment = country.Alpha2,
            Path = country.Alpha2,
            OfficialName = data.OfficialName,
            EnglishName = country.EnglishName,
            ValidFrom = data.ValidFrom,
            Names = names,
            Codes = [.. country.Codes.Select(c => CodeOf(c.Scheme, c.Value, data))],
        });
    }

    /// <summary>Una división, en el nivel siguiente al de su padre y con el código de ese nivel.</summary>
    public static Result<GeoPlace> RegisterDivision(NewDivision division, PlaceParent? parent, (LevelFacts Level, NewCodeFacts Code) facts)
    {
        ArgumentNullException.ThrowIfNull(division);
        var (data, code) = division;
        var error = PlaceRules.CheckParent(parent)
            ?? PlaceRules.CheckLevel(code, facts.Level, facts.Code)
            ?? PlaceRules.CheckCode(code, facts.Code, parent!.CountryCode)
            ?? (facts.Level.CodeLength is { } length && length != code.Value.Length ? SuccessionErrors.CodeHierarchyMismatch : null)
            ?? PlaceRules.CheckParentState(parent)
            ?? (facts.Code.IsTaken ? SuccessionErrors.CodeDuplicate : null);
        return error is not null
            ? Result<GeoPlace>.Failure(error)
            : Result<GeoPlace>.Success(new GeoPlace(Under(parent!, (PlaceType.AdministrativeDivision, code.Value), data) with
            {
                Level = parent!.Level + 1,
                Codes = [CodeOf(code.SchemeCode, code.Value, data)],
            }));
    }

    /// <summary>Una localidad: no tiene código, y su nombre no se repite bajo el mismo padre.</summary>
    public static Result<GeoPlace> RegisterLocality(NewPlace data, PlaceParent? parent, SiblingFacts siblings)
    {
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(siblings);
        var error = PlaceRules.CheckParent(parent) ?? PlaceRules.CheckParentState(parent!) ?? (siblings.HasSameName ? PlaceErrors.NameDuplicate : null);
        return error is not null
            ? Result<GeoPlace>.Failure(error)
            : Result<GeoPlace>.Success(new GeoPlace(Under(
                parent!, (PlaceType.Locality, LocalitySegment.FirstFree(LocalitySegment.Of(data.OfficialName), siblings.Segments, parent!.CountryCode)), data)));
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

    /// <summary>
    /// Lo cuelga de otro padre porque se cargó mal; un cambio por ley es una sucesión. No guarda el padre anterior: nunca fue el suyo. Solo sin
    /// nada dentro, porque la ruta de lo que contiene también cambiaría.
    /// </summary>
    public Result Move(PlaceParent? parent, MoveFacts facts)
    {
        ArgumentNullException.ThrowIfNull(facts);
        if ((PlaceRules.CheckMove(Props.State, parent, facts) ?? CheckNotHistorical() ?? PlaceRules.CheckParentState(parent!)) is { } error)
        {
            return Result.Failure(error);
        }

        if (facts.IsInOpenSuccession || facts.HasDescendants)
        {
            return Result.Failure(facts.IsInOpenSuccession ? SuccessionErrors.PendingReview : SuccessionErrors.HasChildren);
        }

        Change(Props.State with { ParentId = parent!.Id, Path = $"{parent.Path}/{Props.State.PathSegment}" });
        return Result.Success();
    }

    /// <summary>Añade un código de un esquema en el que no tiene ninguno vigente.</summary>
    public Result AddCode(NewPlaceCode added, NewCodeFacts facts)
    {
        ArgumentNullException.ThrowIfNull(added);
        ArgumentNullException.ThrowIfNull(facts);
        var state = Props.State;
        var code = added.Code;
        var error = PlaceRules.CheckApplies(facts.Scheme, state)
            ?? PlaceRules.CheckCode(code, facts, state.Path.Split('/')[0])
            ?? CheckNotHistorical()
            ?? (facts.IsTaken ? SuccessionErrors.CodeDuplicate : null)
            ?? (state.Codes.Any(c => c.IsOpen && c.SchemeCode == code.SchemeCode) ? PlaceErrors.CodeCurrentExists : null);
        if (error is not null)
        {
            return Result.Failure(error);
        }

        Change(state with { Codes = [.. state.Codes, new PlaceCodeEntry(added.Id, code.SchemeCode, code.Value) { ValidFrom = added.ValidFrom, Source = added.Source }] });
        return Result.Success();
    }

    /// <summary>¿Tiene la forma de un UN/LOCODE?</summary>
    internal static bool IsUnLocode(string value) => UnLocodeShape().IsMatch(value);

    private static PlaceNameEntry NameOf((string Name, string Language) text, PlaceNameKind kind, SourceCitation source) =>
        new(Guid.NewGuid(), text.Name, text.Language, kind) { SourceCode = source.Code, SourceVersion = source.Version };

    private static PlaceNameEntry OfficialNameOf(NewPlace data) =>
        NameOf((data.OfficialName, data.LanguageCode), PlaceNameKind.Official, data.Source) with { IsPreferred = true, ValidFrom = data.ValidFrom };

    private static PlaceCodeEntry CodeOf(string scheme, string value, NewPlace data) =>
        new(Guid.NewGuid(), scheme, value) { ValidFrom = data.ValidFrom, Source = data.Source };

    /// <summary>Un lugar nuevo, con su ruta bajo la de su padre y su nombre oficial.</summary>
    private static GeoPlaceState Under(PlaceParent parent, (PlaceType Type, string Segment) child, NewPlace data) => new(Guid.NewGuid(), child.Type, PlaceStatus.Active, 1)
    {
        CountryId = parent.CountryId,
        ParentId = parent.Id,
        PathSegment = child.Segment,
        Path = $"{parent.Path}/{child.Segment}",
        OfficialName = data.OfficialName,
        ValidFrom = data.ValidFrom,
        Names = [OfficialNameOf(data)],
    };

    private string? CheckNotHistorical() => Status == PlaceStatus.Historical ? DomainErrors.Geography.PlaceHistorical : null;

    /// <summary>Lo que no admite el valor.</summary>
    private static string? CheckPort(NewPort port, PlaceParent? parent)
    {
        if (!IsUnLocode(port.UnLocode))
        {
            return SuccessionErrors.CodeInvalidFormat;
        }

        if (PlaceRules.CheckParent(parent) is { } error)
        {
            return error;
        }

        if (!port.UnLocode.StartsWith(parent!.CountryCode, StringComparison.Ordinal))
        {
            return PlaceErrors.CountryMismatch;
        }

        return CheckFunctions(port.Trade);
    }

    private static string? CheckFunctions(TradeData data) => data.Functions.Contains(TradeFunction.BorderCrossing) ? PlaceErrors.FunctionDeprecated : null;

    private string? CheckTrade(TradeData data)
    {
        if (Props.State.Trade is null)
        {
            return DomainErrors.Geography.NotTradeLocation;
        }

        return CheckFunctions(data) ?? CheckNotHistorical();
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
