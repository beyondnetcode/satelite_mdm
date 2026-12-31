namespace Mdm.Application.Test.Parties;

using FluentValidation;
using Mdm.Application.Common;
using Mdm.Application.Parties;
using Mdm.Application.Parties.Commands;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

/// <summary>Forma de las escrituras de Party: el primer error es el código que llega al cliente.</summary>
public sealed class PartyValidatorsTest
{
    private static readonly Guid Id = Guid.NewGuid();

    private static readonly RegisterPartyCommand Registration =
        new("ORGANIZATION", "A1", "Acme", new IdentifierInput("PE", "PE-RUC", "20100412447"));

    private static readonly EstablishmentInput Site = new("BRANCH", "Sede", new AddressInput("Av. Uno", "PE"));

    private static string? FirstError<T>(IValidator<T> validator, T instance) => validator.Validate(instance).Errors.FirstOrDefault()?.ErrorMessage;

    public static TheoryData<RegisterPartyCommand, string?> Registrations => new()
    {
        { Registration, null },
        { Registration with { Type = "organization" }, PartyErrors.Validation.TypeInvalid },
        { Registration with { Code = " " }, DomainErrors.Validation.CodeRequired },
        { Registration with { LegalName = null }, PartyErrors.Validation.LegalNameRequired },
        { Registration with { LegalName = new string('x', 201) }, PartyErrors.Validation.LegalNameTooLong },
        { Registration with { TradeName = new string('x', 201) }, PartyErrors.Validation.TradeNameTooLong },
        { Registration with { PrimaryIdentifier = null }, PartyErrors.Validation.IdentifierValueRequired },
        { Registration with { PrimaryIdentifier = new IdentifierInput("pe", "PE-RUC", "1") }, PartyErrors.Validation.CountryCodeInvalid },
        { Registration with { PrimaryIdentifier = new IdentifierInput(" PE", "PE-RUC", "1") }, PartyErrors.Validation.CountryCodeInvalid },
        { Registration with { PrimaryIdentifier = new IdentifierInput("PE", "PE-RUC", "- -") }, PartyErrors.Validation.IdentifierValueRequired },
        { Registration with { PrimaryIdentifier = new IdentifierInput("PE", null, "1") }, PartyErrors.Validation.SchemeCodeRequired },
        { Registration with { PrimaryIdentifier = new IdentifierInput("PE", "PE-RUC", new string('1', 51)) }, PartyErrors.Validation.IdentifierValueTooLong },
        { Registration with { Roles = [.. Enumerable.Repeat(new RoleInput("CUSTOMER"), 21)] }, PartyErrors.Validation.RolesTooMany },
        { Registration with { Roles = [new RoleInput(null)] }, PartyErrors.Validation.RoleTypeCodeRequired },
        { Registration with { Roles = [null!] }, PartyErrors.Validation.RoleTypeCodeRequired },
        { Registration with { Roles = [new RoleInput("C", new DateOnly(2026, 2, 1), new DateOnly(2026, 1, 1))] }, PartyErrors.Validation.ValidToBeforeValidFrom },
        { Registration with { Roles = [new RoleInput("C", null, new DateOnly(2000, 1, 1))] }, PartyErrors.Validation.ValidToBeforeValidFrom },
        { Registration with { Roles = [new RoleInput("C", CompanyPartyId: Guid.Empty)] }, DomainErrors.Validation.IdRequired },
    };

    [Theory]
    [MemberData(nameof(Registrations))]
    public void Alta(RegisterPartyCommand command, string? error) =>
        FirstError(new RegisterPartyCommandValidator(new(TimeProvider.System)), command).Should().Be(error);

    public static TheoryData<EstablishmentInput, string?> Sites => new()
    {
        { Site with { Purposes = [new("FISCAL", true), new("BILLING", false)] }, null },
        { Site with { KindCode = null }, PartyErrors.Validation.KindCodeRequired },
        { Site with { Name = "" }, DomainErrors.Validation.NameRequired },
        { Site with { TaxEstablishmentCode = "12A4" }, PartyErrors.Validation.TaxEstablishmentCodeInvalid },
        { Site with { Address = null }, PartyErrors.Validation.AddressRequired },
        { Site with { LocationId = Id }, PartyErrors.Validation.AddressOrLocation },
        { Site with { LocationId = Guid.Empty, Address = null }, PartyErrors.Validation.LocationIdInvalid },
        { Site with { Address = new AddressInput("Av.", "PE") { GeoPlaceId = Id, LocalityText = new string('x', 101) } }, AddressErrors.Validation.TextTooLong },
        { Site with { Address = new AddressInput(null, "PE") }, AddressErrors.Validation.Line1Required },
        { Site with { Address = new AddressInput("Av.", "Perú") }, PartyErrors.Validation.CountryCodeInvalid },
        { Site with { Address = new AddressInput("Av.", "PE") { Ubigeo = "15" } }, PartyErrors.Validation.UbigeoInvalid },
        { Site with { Address = new AddressInput("Av.", "PE") { GeoPlaceId = Guid.Empty } }, AddressErrors.Validation.GeoPlaceIdInvalid },
        { Site with { Address = new AddressInput("Av.", "CL") { LocalityText = new string('x', 101) } }, AddressErrors.Validation.TextTooLong },
        { Site with { Address = new AddressInput("Av.", "CL") { AdministrativeAreaText = new string('x', 101) } }, AddressErrors.Validation.TextTooLong },
        { Site with { Address = new AddressInput("Av.", "PE") { District = new string('x', 101) } }, AddressErrors.Validation.TextTooLong },
        { Site with { Purposes = [new("NOPE", true)] }, PartyErrors.Validation.PurposeCodeInvalid },
        { Site with { Purposes = [null!] }, PartyErrors.Validation.PurposeCodeInvalid },
        { Site with { Purposes = [new("FISCAL", true), new("FISCAL", false)] }, PartyErrors.Validation.PurposesDuplicate },
    };

    [Theory]
    [MemberData(nameof(Sites))]
    public void Sede(EstablishmentInput site, string? error)
    {
        FirstError(new OpenEstablishmentCommandValidator(), new OpenEstablishmentCommand(Id, 1, "S1", site)).Should().Be(error);
        FirstError(new ChangeEstablishmentCommandValidator(), new ChangeEstablishmentCommand(Id, 1, Id, site)).Should().Be(error);
    }

    [Fact]
    public void Toda_escritura_exige_id_version_y_un_motivo_que_quepa()
    {
        FirstError(new ChangePartyStatusCommandValidator(), new ChangePartyStatusCommand(Guid.Empty, 1, PartyTransition.Suspend))
            .Should().Be(DomainErrors.Validation.IdRequired);
        FirstError(new RenamePartyCommandValidator(), new RenamePartyCommand(Id, 0, "X", null))
            .Should().Be(ApplicationErrors.Validation.ExpectedVersionInvalid);
        FirstError(new EndPartyPartCommandValidator(), new EndPartyPartCommand(Id, 1, DatedPart.Role, Id) { Reason = new string('x', 5000) })
            .Should().Be(DomainErrors.Validation.ReasonTooLong);
        FirstError(new SetPartyRoleActiveCommandValidator(), new SetPartyRoleActiveCommand(Id, 1, Guid.Empty, true))
            .Should().Be(DomainErrors.Validation.IdRequired);
        FirstError(new ChangeEstablishmentStatusCommandValidator(), new ChangeEstablishmentStatusCommand(Id, 1, Guid.Empty, EstablishmentTransition.Close))
            .Should().Be(DomainErrors.Validation.IdRequired);
    }

    [Fact]
    public void Identificador_rol_y_clasificacion()
    {
        var identifier = new IdentifierInput("PE", "PE-RUC", "1");
        FirstError(new AddPartyIdentifierCommandValidator(), new AddPartyIdentifierCommand(Id, 1, identifier) { ReplacesPrimary = true })
            .Should().Be(PartyErrors.Validation.ReplacesPrimaryRequiresPrimary);
        FirstError(new AddPartyIdentifierCommandValidator(), new AddPartyIdentifierCommand(Id, 1, identifier) { ReplacesPrimary = true, IsPrimary = true })
            .Should().BeNull();
        FirstError(new AssignPartyRoleCommandValidator(new(TimeProvider.System)), new AssignPartyRoleCommand(Id, 1, new RoleInput("")))
            .Should().Be(PartyErrors.Validation.RoleTypeCodeRequired);
        FirstError(new ClassifyPartyCommandValidator(), new ClassifyPartyCommand(Id, 1, "LEGAL_FORM", null))
            .Should().Be(PartyErrors.Validation.ClassificationValueRequired);
    }
}
