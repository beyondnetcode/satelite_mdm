using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

namespace Mdm.Domain.Test.Parties;

/// <summary>Una Party de prueba y las operaciones con las que se escribe. «Hoy» es el 15 de junio de 2026.</summary>
internal static class PartyMother
{
    public const string ValidRuc = "20100412447";
    public const string OtherRuc = "20131312955";

    public static readonly DateOnly Today = new(2026, 6, 15);
    public static readonly Guid Company = Guid.Parse("c0c0c0c0-0000-0000-0000-000000000001");
    public static readonly Guid OtherCompany = Guid.Parse("c0c0c0c0-0000-0000-0000-000000000002");

    private static readonly HashSet<PartyType> Both = [PartyType.ORGANIZATION, PartyType.PERSON];
    private static readonly HashSet<PartyType> Organization = [PartyType.ORGANIZATION];

    public static PartyCatalogs Catalogs { get; } = new(
        new Dictionary<string, IdentifierScheme>
        {
            ["PE-RUC"] = new("PE-RUC", "PE") { Pattern = "^[0-9]{11}$", MinLength = 11, MaxLength = 11, IsFiscal = true, IsActive = true, AllowedTypes = Both },
            ["PE-PARTIDA"] = new("PE-PARTIDA", "PE") { Pattern = "^[0-9]{8}$", MinLength = 8, MaxLength = 8, IsActive = true, AllowedTypes = Organization },
            ["PE-DNI"] = new("PE-DNI", "PE") { MinLength = 8, MaxLength = 8, IsActive = true, AllowedTypes = new HashSet<PartyType> { PartyType.PERSON } },
            ["EC-RUC"] = new("EC-RUC", "EC") { MinLength = 13, MaxLength = 13, IsFiscal = true, AllowedTypes = Both },
        },
        new Dictionary<string, RoleType>
        {
            ["CUSTOMER"] = new("CUSTOMER") { IsActive = true, AllowedTypes = Both },
            ["SUPPLIER"] = new("SUPPLIER") { IsActive = true, AllowedTypes = Both },
            ["OLD"] = new("OLD") { AllowedTypes = Both },
            ["ONLY_PERSON"] = new("ONLY_PERSON") { IsActive = true, AllowedTypes = new HashSet<PartyType> { PartyType.PERSON } },
            [RoleType.InternalCompany] = new(RoleType.InternalCompany) { IsActive = true, RequiresFiscalIdentifier = true, AllowsBusinessUnits = true, AllowedTypes = Organization },
        })
    {
        Classifications = new Dictionary<string, IReadOnlySet<string>> { ["LEGAL_FORM"] = new HashSet<string> { "PE-SA", "PE-SAC" } },
        Kinds = new Dictionary<string, EstablishmentKind> { ["BRANCH"] = new("BRANCH", true), ["HEAD_OFFICE"] = new("HEAD_OFFICE", false) },
        FillingSiteKinds = new HashSet<string> { "PACKING_PLANT", "WAREHOUSE" },
        Countries = new HashSet<string> { "PE", "CL" },
    };

    public static PartyOperation Operation(PartyFacts? facts = null) => new(
        ActorId.Create("ana"), Today, Catalogs, facts ?? new PartyFacts { InternalCompanies = new HashSet<Guid> { Company, OtherCompany } })
    {
        Now = new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero),
    };

    public static NewIdentifier Ruc(string value = ValidRuc) => new(new IdentifierKey("PE", "PE-RUC", value), new DateOnly(2026, 1, 1)) { IsPrimary = true };

    public static NewIdentifier Partida(string value = "12345678") => new(new IdentifierKey("PE", "PE-PARTIDA", value), new DateOnly(2026, 1, 1));

    public static NewRole Role(string type = "CUSTOMER", Guid? company = null) => new(type, new Validity(new DateOnly(2026, 1, 1), null), company);

    public static NewParty New(params NewRole[] roles) => new(PartyType.ORGANIZATION, Code.Create("acme"), new PartyNames("Acme S.A.", null), Ruc(), roles);

    public static Party Registered(params NewRole[] roles) => Party.Register(New(roles), Operation()).Value;

    public static EstablishmentData Site(params EstablishmentPurpose[] purposes) =>
        new("BRANCH", "Sede", new PostalAddress("Av. Uno 123", "PE")) { Purposes = purposes };
}
