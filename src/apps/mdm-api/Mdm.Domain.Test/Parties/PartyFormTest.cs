using FluentAssertions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;
using static Mdm.Domain.Test.Parties.PartyMother;

namespace Mdm.Domain.Test.Parties;

/// <summary>La Party rechaza por sí misma un dato mal formado, sin depender de quien la llame (D-088).</summary>
public sealed class PartyFormTest
{
    private static readonly PartyOperation Nobody = Operation() with { Actor = ActorId.Create("") };

    public static TheoryData<string, NewParty> Malformed => new()
    {
        { DomainErrors.Validation.CodeRequired, New() with { Code = Code.Create("") } },
        { PartyErrors.Validation.LegalNameRequired, New() with { Names = new PartyNames(" ", null) } },
        { PartyErrors.Validation.TradeNameTooLong, New() with { Names = new PartyNames("Acme", new string('x', 201)) } },
        { PartyErrors.Validation.IdentifierValueRequired, New() with { Identifier = Ruc("") } },
        { PartyErrors.Validation.RoleTypeCodeRequired, New(Role("")) },
        { PartyErrors.Validation.ValidToBeforeValidFrom, New(Role() with { Validity = new Validity(Today, Today.AddDays(-1)) }) },
        { DomainErrors.Validation.IdRequired, New(Role(company: Guid.Empty)) },
    };

    [Theory]
    [MemberData(nameof(Malformed))]
    public void Un_alta_mal_formada_no_crea_la_party(string error, NewParty data) => Party.Register(data, Operation()).Error.Should().Be(error);

    [Fact]
    public void Sin_actor_no_se_escribe()
    {
        Party.Register(New(), Nobody).Error.Should().Be(DomainErrors.Validation.ActorRequired);
        Registered().Suspend(Nobody).Error.Should().Be(DomainErrors.Validation.ActorRequired);
    }

    [Fact]
    public void Un_cambio_mal_formado_deja_la_party_como_estaba()
    {
        var party = Registered(Role());
        var role = party.Roles[0];

        party.Rename(new PartyNames("", null), Operation()).Error.Should().Be(PartyErrors.Validation.LegalNameRequired);
        party.AddIdentifier(Partida(""), Operation()).Error.Should().Be(PartyErrors.Validation.IdentifierValueRequired);
        party.AssignRole(Role(""), Operation()).Error.Should().Be(PartyErrors.Validation.RoleTypeCodeRequired);
        party.TerminateRole(role.Id, role.Validity.From.AddDays(-1), Operation()).Error.Should().Be(PartyErrors.Validation.ValidToBeforeValidFrom);
        party.Classify(new NewClassification("LEGAL_FORM", "", Today, false), Operation()).Error.Should().Be(PartyErrors.Validation.ClassificationValueRequired);
        party.OpenEstablishment(Code.Create(""), Site(), Operation()).Error.Should().Be(DomainErrors.Validation.CodeRequired);
        party.OpenEstablishment(Code.Create("S"), Site() with { Name = "" }, Operation()).Error.Should().Be(DomainErrors.Validation.NameRequired);
        party.OpenEstablishment(Code.Create("S"), Site() with { TaxEstablishmentCode = "12" }, Operation())
            .Error.Should().Be(PartyErrors.Validation.TaxEstablishmentCodeInvalid);

        party.Version.Should().Be(1);
        party.Names.LegalName.Should().Be("Acme S.A.");
        party.Establishments.Should().BeEmpty();
    }
}
