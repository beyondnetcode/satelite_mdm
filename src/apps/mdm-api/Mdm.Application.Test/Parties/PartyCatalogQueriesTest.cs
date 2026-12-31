namespace Mdm.Application.Test.Parties;

using Moq;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Parties.DTOs;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Parties;

/// <summary>Lecturas de Party y filtros de sus catálogos.</summary>
public sealed class PartyCatalogQueriesTest
{
    private readonly Mock<IPartyReadStore> _store = new();

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Una_Party_que_no_existe_es_no_encontrada() =>
        (await new GetPartyQueryHandler(_store.Object, new(TimeProvider.System)).Handle(new GetPartyQuery(Guid.NewGuid()), Ct)).Error.Should().Be(PartyErrors.NotFound);

    [Fact]
    public async Task Los_esquemas_se_filtran_por_pais_tipo_y_estado()
    {
        _store.Setup(s => s.ListIdentifierSchemesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(
        [
            new IdentifierSchemeDto("PE-RUC", "RUC", true) { CountryCode = "PE", AllowedPartyTypes = ["ORGANIZATION", "PERSON"] },
            new IdentifierSchemeDto("PE-DNI", "DNI", true) { CountryCode = "PE", AllowedPartyTypes = ["PERSON"] },
            new IdentifierSchemeDto("EC-RUC", "RUC", false) { CountryCode = "EC", AllowedPartyTypes = ["ORGANIZATION"] },
        ]);
        var handler = new ListIdentifierSchemesQueryHandler(_store.Object);

        async Task<IEnumerable<string>> Codes(ListIdentifierSchemesQuery query) => (await handler.Handle(query, Ct)).Value.Select(s => s.Code);

        (await Codes(new(null, null, false))).Should().Equal("PE-RUC", "PE-DNI");
        (await Codes(new("PE", "ORGANIZATION", false))).Should().Equal("PE-RUC");
        (await Codes(new("EC", null, true))).Should().Equal("EC-RUC");
    }

    [Fact]
    public async Task Roles_y_tipos_de_sede_inactivos_solo_salen_si_se_piden()
    {
        _store.Setup(s => s.ListRoleTypesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(
            [new PartyRoleTypeDto("A", "A", true) { AllowedPartyTypes = ["PERSON"] }, new PartyRoleTypeDto("B", "B", false) { AllowedPartyTypes = ["PERSON"] }]);
        _store.Setup(s => s.ListEstablishmentKindsAsync(It.IsAny<CancellationToken>())).ReturnsAsync(
            [new EstablishmentKindDto("A", "A", true, true), new EstablishmentKindDto("B", "B", false, true)]);
        _store.Setup(s => s.ListClassificationSchemesAsync(It.IsAny<CancellationToken>())).ReturnsAsync([new ClassificationSchemeDto("L", "L", false, [])]);

        (await new ListPartyRoleTypesQueryHandler(_store.Object).Handle(new(null, false), Ct)).Value.Should().ContainSingle();
        (await new ListPartyRoleTypesQueryHandler(_store.Object).Handle(new("PERSON", true), Ct)).Value.Should().HaveCount(2);
        (await new ListEstablishmentKindsQueryHandler(_store.Object).Handle(new(false), Ct)).Value.Should().ContainSingle();
        (await new ListClassificationSchemesQueryHandler(_store.Object).Handle(new(), Ct)).Value.Should().ContainSingle();
    }
}
