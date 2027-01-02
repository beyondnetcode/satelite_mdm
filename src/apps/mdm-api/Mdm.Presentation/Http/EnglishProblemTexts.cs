using System.Collections.Frozen;
using Mdm.Application.Common;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.BusinessUnits;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Geography.Places;
using Mdm.Domain.Geography.PostalZones;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;
using Mdm.Domain.PartyRelationships;
using Mdm.Domain.Regional;
using Mdm.Domain.ServiceCategories;
using Mdm.Domain.Services;
using Mdm.Domain.TaxCatalogs;
using Mdm.Domain.Units;

namespace Mdm.Presentation.Http;

/// <summary>
/// Los textos de los errores en inglés, por el código del dominio y no por el <c>code</c> público, que varios comparten
/// (<c>common.not_found</c>). El español va en cada <see cref="ProblemSpec"/>; una prueba exige que ningún código se quede sin su traducción.
/// </summary>
internal static class EnglishProblemTexts
{
    private const string NotFoundTitle = "Resource not found";
    private const string CodeInUse = "The code is already in use";

    private static readonly FrozenDictionary<string, ProblemText> Texts =
        Common().Concat(Parties()).Concat(PartyRules()).Concat(Addresses()).Concat(Places()).Concat(Imports())
            .Concat(PlaceWrites()).Concat(Successions()).Concat(Locations()).Concat(ExternalSystems()).Concat(Currencies()).Concat(Units()).Concat(ServiceCategories()).Concat(TaxCatalogs())
            .Concat(Services()).Concat(ServiceParts()).Concat(BusinessUnits()).Concat(Relationships())
            .ToFrozenDictionary(t => t.Error, t => new ProblemText(t.Title, t.Detail), StringComparer.Ordinal);

    public static bool Contains(string error) => Texts.ContainsKey(error);

    /// <summary>Los textos del error en ese idioma. Todos los <c>validation.*</c> comparten el suyo: el campo va en <c>errors</c>.</summary>
    public static ProblemText In(string language, string error, ProblemSpec spec)
    {
        var key = spec.Code == DomainErrorStatusMapper.ValidationFailed ? DomainErrorStatusMapper.ValidationFailed : error;
        return language == ProblemLanguage.English && Texts.TryGetValue(key, out var english) ? english : new ProblemText(spec.Title, spec.Detail);
    }

    private static (string Error, string Title, string Detail)[] Common() =>
    [
        (DomainErrorStatusMapper.ValidationFailed, "The request is not valid", "Correct the fields listed in errors and try again."),
        (ApplicationErrors.Tenants.DataErasureInProgress, "The company's data is being deleted", "The company asked to start over. Try again once the deletion has finished."),
        (ApplicationErrors.Server.Busy, "Another operation is using the same data", "Nothing was saved. Wait for the time given in Retry-After and try again."),
        (ApplicationErrors.Events.NotConfigured, "Event publishing is not configured", "This environment has no Kafka to publish to."),
        (ApplicationErrors.Events.RepublishInProgress, "A republication is already running", "Wait for it to finish and request it again."),
        (DomainErrorStatusMapper.PreconditionRequired, "The If-Match precondition is missing", "Writing requires If-Match with the current ETag of the resource; If-Match: * is not accepted."),
        (ApplicationErrors.VersionMismatch, "The version changed", "The current version is not the one in the precondition. Read the resource again and retry."),
        (ApplicationErrors.UserRequired, "An authenticated user is required", "The bearer token does not identify a user (the sub claim is missing)."),
        (DomainErrors.SuiteTenant.NotFound, NotFoundTitle, "The tenant does not exist."),
        (DomainErrors.Geography.CountryNotFound, NotFoundTitle, "The country is not in the master data."),
        (DomainErrors.Regional.CountryUnknown, NotFoundTitle, "That code does not belong to any ISO 3166-1 country."),
        (DomainErrors.Regional.SettingsNotFound, NotFoundTitle, "That country has no regional settings yet."),
    ];

    private static (string Error, string Title, string Detail)[] BusinessUnits() =>
    [
        (BusinessUnitErrors.NotFound, NotFoundTitle, "No business unit has that code."),
        (BusinessUnitErrors.CodeInvalid, "The business unit code is not valid", "It starts with a letter and has 2 to 50 letters, digits or underscores."),
        (BusinessUnitErrors.CodeDuplicate, CodeInUse, "Another business unit, even if deactivated, uses that code; codes are not reused."),
        (BusinessUnitErrors.AlreadyActive, "The business unit is already active", "The business unit is not deactivated."),
        (BusinessUnitErrors.AlreadyInactive, "The business unit is already deactivated", "The business unit is already deactivated."),
        (PartyFillingSiteErrors.KindNotSupported, "The filling site kind is not supported", "That kind does not exist or is inactive."),
        (PartyFillingSiteErrors.DangerousGoodsNotAccepted, "The site does not accept dangerous goods", "Mark that it accepts dangerous goods to state which IMO classes it takes."),
        (PartyFillingSiteErrors.DangerousGoodsUnknown, "The IMO class does not exist", "One of the accepted IMO classes is not in the catalogue."),
        (PartyFillingSiteErrors.LocationNotFound, "The location does not exist", "No location of the tenant has that identifier."),
        (PartyFillingSiteErrors.LocationNotUsable, "The location does not take new uses", "It is inactive or outside its validity."),
        (PartyFillingSiteErrors.CapacityExceedsSite, "The zone does not fit in the site", "The capacity of an active zone does not exceed that of its site."),
        (PartyFillingSiteErrors.EstablishmentClosed, "The establishment is closed", "A closed establishment does not open or reactivate filling sites."),
        (PartyFillingSiteErrors.CodeNotUnique, CodeInUse, "Another filling site of the partner, even if closed, uses that code; codes are not reused."),
        (PartyFillingSiteErrors.Closed, "The filling site is closed", "Closing is final: neither the site nor its zones change."),
        (PartyFillingSiteErrors.AlreadyActive, "The filling site is already active", "The site is not inactive."),
        (PartyFillingSiteErrors.AlreadyInactive, "The filling site is already inactive", "The site is already inactive."),
        (PartyFillingSiteErrors.ZoneCodeNotUnique, CodeInUse, "Another zone of the site, even if inactive, uses that code."),
        (PartyFillingSiteErrors.ZoneAlreadyActive, "The zone is already active", "The zone is not inactive."),
        (PartyFillingSiteErrors.ZoneAlreadyInactive, "The zone is already inactive", "The zone is already inactive."),
        (AssignmentListErrors.FilterForbidden, "You do not have permission", "Searching by system or only for effective assignments is for those who can view organizations."),
        (PartyBusinessUnitErrors.BusinessUnitUnknown, "The business unit does not exist", "That business unit is not in the catalogue."),
        (PartyBusinessUnitErrors.BusinessUnitInactive, "The business unit is inactive", "An inactive business unit is not assigned to anyone else."),
        (PartyBusinessUnitErrors.SystemUnknown, "The system does not exist", "No external system of the tenant has that code."),
        (PartyBusinessUnitErrors.SystemInactive, "The system is inactive", "An inactive system is not added to a business unit."),
        (PartyBusinessUnitErrors.SystemNotAssignable, "The system cannot be assigned", "A business unit only uses the group's own systems, not those of a customer."),
        (PartyBusinessUnitErrors.SystemInstanceUnknown, "The system instance does not exist", "That system has no instance with that code."),
        (PartyBusinessUnitErrors.SystemInstanceInactive, "The system instance is inactive", "Choose an active instance of the system."),
        (PartyBusinessUnitErrors.SystemDuplicate, "The system is repeated", "Each system goes only once in the business unit."),
        (PartyBusinessUnitErrors.SystemDateOutsideAssignment, "The system date is outside the assignment", "A system is added and removed within the validity of the assignment."),
        (PartyBusinessUnitErrors.ValidityOutsideRole, "The validity is outside the role", "The assignment stays within the validity of the group company role that enables it."),
        (PartyBusinessUnitErrors.RoleRequired, "A current group company role is missing", "Only a partner with a current and active role that allows business units can have them."),
        (PartyBusinessUnitErrors.Overlap, "The business unit is already assigned on those dates", "It overlaps with another assignment of the same business unit."),
        (PartyBusinessUnitErrors.Ended, "The assignment has ended", "Ending is final: assign the business unit again."),
    ];

    private static (string Error, string Title, string Detail)[] Relationships() =>
    [
        (PartyRelationshipErrors.NotFound, NotFoundTitle, "No relationship of the tenant has that identifier."),
        (PartyRelationshipErrors.SelfReference, "A partner cannot be related to itself", "Choose a different partner for one of the two ends."),
        (PartyRelationshipErrors.KindUnknown, "The relationship type does not exist", "That relationship type does not exist or is inactive."),
        (PartyRelationshipErrors.PartyNotFound, "One of the partners does not exist", "No partner of the tenant has that identifier."),
        (PartyRelationshipErrors.Cycle, "The relationship would close a cycle", "A partner would end up above itself in that hierarchy."),
        (PartyRelationshipErrors.RoleRequired, "A role required by the relationship type is missing", "The partner at that end has none of the roles in requiredRoleTypeCodes."),
        (PartyRelationshipErrors.RoleNotCurrent, "The required role is not current", "The partner at that end has one of the roles in requiredRoleTypeCodes, but not on the day the relationship starts."),
        (PartyRelationshipErrors.PartyNotActive, "One of the partners no longer accepts relationships", "An archived or merged partner does not start relationships."),
        (PartyRelationshipErrors.Overlap, "They are already related on those dates", "It overlaps with another relationship of the same type between the same two partners."),
        (PartyRelationshipErrors.AlreadyEnded, "The relationship has ended", "Ending is final: start another relationship."),
        (RelationshipKindErrors.NotFound, NotFoundTitle, "No relationship type has that code."),
        (RelationshipKindErrors.RoleTypeUnknown, "The role type does not exist", "One of the role types is not in the catalogue."),
        (RelationshipKindErrors.EndRuleRequired, "That end cannot be left without roles", "The relationship type requires at least one role at that end."),
        (RelationshipKindErrors.RoleTypeInactive, "The role type is inactive", "An inactive role type is not added to a rule."),
        (RelationshipKindErrors.RoleInUse, "There are current or upcoming relationships that depend on that role", "End or annul them, or keep the role. The impact query says which ones they are."),
    ];

    private static (string Error, string Title, string Detail)[] Parties() =>
    [
        (PartyErrors.NotFound, NotFoundTitle, "The business partner, or the part of it you indicated, does not exist."),
        (PartyErrors.TenantCompanyNotFound, NotFoundTitle, "The tenant has no linked company."),
        (PartyErrors.PersonNotSupported, "People are not supported yet", "Registering people awaits the decision on personal data. Register an organization."),
        (PartyErrors.LocationNotSupported, "The location is not supported yet", "The partner's own location is not stored yet; the one of its sites is. Send the request without location."),
        (PartyErrors.SchemeUnknown, "The identifier scheme does not exist", "That scheme does not exist, is inactive or belongs to another country."),
        (PartyErrors.SchemeNotAllowed, "The scheme does not accept this type of partner", "Choose a scheme allowed for the type of partner."),
        (PartyErrors.IdentifierFormat, "The identifier does not have the expected format", "The value does not match the length or the pattern of its scheme."),
        (PartyErrors.IdentifierCheckDigit, "The check digit does not match", "Review the number: its check digit is not correct."),
        (PartyErrors.RoleTypeUnknown, "The role type does not exist", "That role type is not in the catalogue."),
        (PartyErrors.RoleTypeNotAllowed, "The role does not accept this type of partner", "Choose a role allowed for the type of partner."),
        (PartyErrors.RoleCompanyInvalid, "The company of the role is not valid", "It must be another partner of the tenant with a current group company role."),
        (PartyErrors.RoleCompanyNotAllowed, "This role does not accept a company", "The group company role applies to the whole tenant."),
        (PartyErrors.ClassificationSchemeUnknown, "The classification does not exist", "That classification scheme is not active in the catalogue."),
        (PartyErrors.ClassificationValueUnknown, "The classification value does not exist", "That value is not active in its scheme."),
        (PartyErrors.EstablishmentKindUnknown, "The site type does not exist", "That site type is not active in the catalogue."),
        (PartyErrors.EstablishmentKindNotSupported, "The site type is no longer used", "Choose another type; only the sites that already had it keep it."),
        (PartyErrors.EstablishmentLocationNotFound, "The location of the site does not exist", "No location of the tenant has that identifier."),
        (PartyErrors.EstablishmentLocationNotUsable, "The location does not accept new uses", "It is deactivated or outside its validity: choose another one or activate it."),
        (PartyErrors.EstablishmentLocationWithoutAddress, "The location has no address", "A site needs a postal address: complete it in the location."),
        (PartyErrors.EstablishmentLocationRequired, "The site already has a location", "Correct the address in its location or choose another one; it does not go back to having its own address."),
        (PartyErrors.TenantCompanyPartyNotFound, "The chosen partner does not exist", "No partner of the tenant has that identifier."),
        (PartyErrors.TenantCompanyPartyNotEligible, "The partner cannot be the tenant's company", "It must be an active organization with a current group company role."),
        (PartyListErrors.FilterRequired, "A filter is missing", "Give at least one of the filters in requiredFilters."),
        (PartyListErrors.LimitOutOfRange, "The limit is out of range", "limit goes from 1 to maxLimit."),
        (PartyListErrors.RangeExceeded, "The period is too long", "Request at most the days in maxDays, or narrow the query further."),
    ];

    private static (string Error, string Title, string Detail)[] PartyRules() =>
    [
        (PartyErrors.CodeNotUnique, CodeInUse, "Another partner, even an archived one, uses that code; codes are not reused."),
        (PartyErrors.Archived, "The partner is archived", "An archived partner is read-only."),
        (PartyErrors.Merged, "The partner is merged", "A merged partner is read-only."),
        (PartyErrors.AlreadyActive, "The partner is already active", "The partner is not suspended."),
        (PartyErrors.AlreadySuspended, "The partner is already suspended", "The partner is already in the suspended state."),
        (PartyErrors.NotActive, "The partner is not active", "The operation requires an active partner."),
        (PartyErrors.IdentifierDuplicate, "The identifier is already registered", "Another partner of the tenant, in any state, has or had that identifier."),
        (PartyErrors.PrimaryExists, "There is already a primary identifier", "To change it, send replacesPrimary."),
        (PartyErrors.PrimaryRequired, "The primary identifier cannot be expired", "Add another primary identifier that replaces it."),
        (PartyErrors.FiscalRequired, "A tax identifier is required", "A group company always keeps a current tax identifier."),
        (PartyErrors.IdentifierAlreadyExpired, "The identifier has already expired", "Its validity has already ended."),
        (PartyErrors.RoleFiscalRequired, "The role requires a tax identifier", "Add a current tax identifier before assigning the role."),
        (PartyErrors.RoleOverlap, "The role is already assigned on those dates", "It overlaps with the same role for the same company or for the whole tenant."),
        (PartyErrors.RoleAlreadyActive, "The role is already active", "The role is not suspended."),
        (PartyErrors.RoleAlreadySuspended, "The role is already suspended", "The role is already in the suspended state."),
        (PartyErrors.RoleTerminated, "The role is terminated", "Terminating is final: assign the role again."),
        (PartyErrors.RoleTypeInactive, "The role type is inactive", "An inactive type cannot be assigned."),
        (PartyErrors.ClassificationOverlap, "There is already a classification on those dates", "To change the current one, send replacesCurrent."),
        (PartyErrors.ClassificationAlreadyEnded, "The classification has already ended", "The classification already has an end date."),
        (PartyErrors.EstablishmentCodeNotUnique, "The site code is already in use", "Another site of the partner, even a closed one, uses that code."),
        (PartyErrors.PrincipalExists, "There is already a main site", "Remove the mark from the current main site."),
        (PartyErrors.PurposeDefaultExists, "There is already a default site for that use", "Only one active site can be the suggested one for each use."),
        (PartyErrors.EstablishmentAlreadyActive, "The site is already active", "The site is not deactivated."),
        (PartyErrors.EstablishmentAlreadyInactive, "The site is already deactivated", "The site is already in the deactivated state."),
        (PartyErrors.EstablishmentClosed, "The site is closed", "Closing is final: a closed site cannot be changed or reactivated."),
    ];

    private static (string Error, string Title, string Detail)[] Addresses() =>
    [
        (AddressErrors.CountryUnknown, "The country of the address is not active", "Choose an active country from the master data."),
        (AddressErrors.PlaceNotFound, "The place of the address does not exist", "No place in Geography has that identifier."),
        (AddressErrors.PlaceNotActive, "The place of the address is not active", "Choose an active place of the same country."),
        (AddressErrors.PlaceNotAddressLevel, "The place cannot be used as an address", "Choose a place of the country's last level; in Peru, a district."),
        (AddressErrors.PlaceCountryMismatch, "The place belongs to another country", "The place in geoPlaceId must belong to the country in countryCode."),
        (AddressErrors.PlaceRequired, "The place of the address is missing", "The divisions of the country are loaded: send geoPlaceId."),
        (AddressErrors.TextMismatch, "The texts are not those of the place", "With geoPlaceId, the names and the code are read from the place: do not send them."),
    ];

    private static (string Error, string Title, string Detail)[] Places() =>
    [
        (DomainErrors.Geography.PlaceNotFound, NotFoundTitle, "No place has that identifier or that code."),
        (DomainErrors.Geography.SchemaNotDeclared, "The country has no declared levels", "The country exists, but its divisions have not been loaded yet."),
        (DomainErrors.Geography.CodeAmbiguous, "The code belongs to more than one place", "Repeat the query with scheme: choose one of those in candidateSchemes."),
        (DomainErrors.Geography.NotTradeLocation, "The place is not a trade location", "That place exists, but it is not a port or another place with a UN/LOCODE."),
        (DomainErrors.Geography.PlaceHistorical, "The place no longer exists", "It ceased to exist by law: it is kept, but it does not change."),
        (PlaceNameErrors.NotFound, NotFoundTitle, "The place does not have that name."),
        (PlaceNameErrors.Duplicate, "The place already has that name", "It is a current name of the same kind and in the same language."),
        (PlaceNameErrors.AlreadyExpired, "The name has already expired", "It accepts no more changes."),
        (PlaceNameErrors.OfficialNotExpirable, "The official name cannot be expired", "Correct it, or propose a succession if it changed by law."),
        (PlaceNameErrors.OfficialNotInLanguage, "There is no official name in that language", "Only an official name the place already has can be corrected."),
        (PlaceNameErrors.PlaceTypeNotSupported, "This name is not corrected here", "The name of a country and that of a port come from their source."),
        (PostalZoneErrors.NotFound, NotFoundTitle, "No postal zone has that identifier."),
        (PostalZoneErrors.CodeDuplicate, "The country already has that postal code", "There is a current zone with that code."),
        (PostalZoneErrors.AlreadyExpired, "The postal zone has already expired", "It accepts no more changes."),
        (PostalZoneErrors.NotUsedByCountry, "MDM knows nothing about postal codes in that country", "The country does not use them, or nobody has declared what they look like."),
        (PostalZoneErrors.InvalidFormat, "The postal code does not have its country's format", "See postalCodePattern in its levels."),
        (PostalZoneErrors.PlaceCountryMismatch, "A place belongs to another country", "The zone and its places belong to the same country."),
        (PostalZoneErrors.PlaceUnknown, "A place does not exist", "Review the identifiers in placeIds."),
    ];

    private static (string Error, string Title, string Detail)[] Imports() =>
    [
        (GeoImportErrors.NotFound, NotFoundTitle, "No import has that identifier."),
        (GeoImportErrors.SourceUnknown, "The source does not exist", "sourceCode is not one of the MDM sources."),
        (GeoImportErrors.FileUnsupported, "MDM cannot read this file", "Today only the UNECE UN/LOCODE publication in CSV (UNLOCODE_CSV format) can be imported, on its own or in its zip."),
        (GeoImportErrors.DiffNotFound, "A difference does not belong to this batch", "No decision was saved: review the diffId values and try again."),
        (GeoImportErrors.DuplicateFile, "That file was already uploaded", "Another batch of the same source has exactly that file, and uploading it again would not load anything that was missing."),
        (GeoImportErrors.NotReady, "The batch is not ready for review", "Wait until it is in ReadyForReview; if it failed, upload the file again."),
        (GeoImportErrors.AlreadyDecided, "The batch was already decided", "Someone already approved or rejected it."),
        (GeoImportErrors.NotReviewed, "There are differences left to decide", "Accept or exclude all those that need a decision and approve again."),
        (GeoImportErrors.Stale, "The places changed since the review", "Reject this batch and upload the file again to compare it with the current data."),
        (GeoImportErrors.SameActor, "Another person must decide", "Whoever uploaded the file cannot approve or reject it."),
    ];

    private static (string Error, string Title, string Detail)[] PlaceWrites() =>
    [
        (PlaceErrors.AlreadyActive, "The place is already active", "It is not deactivated."),
        (PlaceErrors.AlreadyInactive, "The place is already deactivated", "Reactivate it if it is needed again."),
        (PlaceErrors.CountryMismatch, "The code belongs to another country", "Its first two letters must be those of the country of the place that contains it."),
        (PlaceErrors.Cycle, "A place cannot belong to itself", "The chosen parent is the place itself or is inside it."),
        (PlaceErrors.NameDuplicate, "There is already a place with that name", "The same parent has another place with the same name."),
        (PlaceErrors.SchemeNotApplicable, "That scheme does not give codes to this place", "It belongs to another country or to another type of place. A locality is registered without a code."),
        (PlaceErrors.CodeCurrentExists, "The place already has a code in that scheme", "It can only have one in force."),
        (PlaceErrors.LadderMissing, "The country has no declared levels", "Without them its divisions cannot be registered; localities and ports can."),
        (PlaceErrors.FunctionDeprecated, "That function is no longer assigned", "BORDER_CROSSING is only kept where UNECE had already set it."),
    ];

    private static (string Error, string Title, string Detail)[] Successions() =>
    [
        (SuccessionErrors.NotFound, NotFoundTitle, "No succession has that identifier."),
        (SuccessionErrors.ParticipantNotFound, NotFoundTitle, "That participant does not belong to this succession."),
        (SuccessionErrors.ReviewNotFound, NotFoundTitle, "That address is not affected by this succession."),
        (SuccessionErrors.ParticipantsInvalid, "The participants do not match the type", "All must be divisions of the same country and level, without repeats, and with the roles the succession type requires."),
        (SuccessionErrors.PendingReview, "A place is already in another succession", "Wait until it is rejected or applied, and try again."),
        (SuccessionErrors.SuccessorNotActive, "A place that remains is not active", "Activate it before approving."),
        (SuccessionErrors.AlreadyDecided, "The succession was already decided", "Someone already approved or rejected it."),
        (SuccessionErrors.SameActor, "Another person must decide", "Whoever proposed the succession cannot approve or reject it."),
        (SuccessionErrors.ParticipantNotFailed, "That place has not failed", "Only one that is no longer being attempted can be retried."),
        (SuccessionErrors.NotApproved, "The succession is not approved", "Its addresses are decided once it is approved."),
        (SuccessionErrors.ParentNotFound, "The parent does not exist", "No place has that identifier."),
        (SuccessionErrors.ParentLevelInvalid, "That place cannot be the parent", "For a division it is another place, of the same country and of the level immediately above; for a port or a locality, the country or a division."),
        (SuccessionErrors.ParentInactive, "The parent is not active", "Choose an active one, or reactivate it first."),
        (SuccessionErrors.HasChildren, "The place contains others", "First resolve the places that depend on it."),
        (SuccessionErrors.SchemeUnknown, "The scheme is not valid for this place", "It does not exist, it is deactivated, or the place has no code in it to change."),
        (SuccessionErrors.CodeInvalidFormat, "The code does not have its scheme's format", "Review its length and its characters."),
        (SuccessionErrors.CodeHierarchyMismatch, "The code does not start with its parent's", "In this scheme the code of a place starts with that of the place that contains it."),
        (SuccessionErrors.CodeDuplicate, "Another place has or had that code", "A code belongs to a single place forever."),
        (SuccessionErrors.TargetInvalid, "The chosen place is not valid", "With Reassign, targetPlaceId must be a candidate; with Keep, it is not sent."),
        (SuccessionErrors.AlreadyResolved, "That address was already decided", "The decision is not repeated."),
    ];

    private static (string Error, string Title, string Detail)[] Locations() =>
    [
        (LocationErrors.NotFound, NotFoundTitle, "The location, or the identifier of it you indicated, does not exist."),
        (LocationErrors.TypeUnknown, "The location type does not exist", "That type is not active in the catalogue."),
        (LocationErrors.ParentNotFound, "The containing location does not exist", "No location of the tenant has that identifier."),
        (LocationErrors.ParentCycle, "The location would contain itself", "Choose another location to contain it."),
        (LocationErrors.CountryImmutable, "The country of a location does not change", "A site does not move to another country: register another location."),
        (LocationErrors.AddressImmutable, "The address cannot be removed", "Correct it; whoever uses the location relies on it."),
        (LocationErrors.PointSourceNotStorable, "The source of the point does not allow storing it", "That source does not exist or its licence does not allow storing the point."),
        (GeocodingErrors.NotConfigured, "Geocoding is not configured", "There is no provider to suggest the point; enter it by hand."),
        (GeocodingErrors.Unavailable, "The geocoder is not responding", "Try again later or enter the point by hand."),
        (LocationErrors.CodeNotUnique, CodeInUse, "Another location, even a deactivated one, uses that code."),
        (LocationErrors.AlreadyActive, "The location is already active", "The location is not deactivated."),
        (LocationErrors.AlreadyInactive, "The location is already deactivated", "The location is already in the deactivated state."),
        (LocationErrors.IdentifierDuplicate, "The identifier is already registered", "Another location of the tenant has it on those dates."),
        (LocationErrors.IdentifierAlreadyEnded, "The identifier has already ended", "The identifier already has an end date."),
    ];

    private static (string Error, string Title, string Detail)[] Units() =>
    [
        (UnitOfMeasureErrors.NotFound, NotFoundTitle, "No unit of measure has that code."),
        (UnitOfMeasureErrors.CodeInvalid, "The unit code is not valid", "It starts with a letter and has 2 to 50 letters, digits or underscores."),
        (UnitOfMeasureErrors.CodeImmutable, "The code cannot be changed", "The code in the body must be the one of the unit."),
        (UnitOfMeasureErrors.NotConvertible, "This unit is not converted", "Only units of mass, volume, length and time have an equivalence."),
        (UnitOfMeasureErrors.ReferenceMismatch, "The reference unit is not the one of its dimension", "Use KGM for mass, MTQ for volume, MTR for length and SEC for time."),
        (UnitOfMeasureErrors.CodeNotUnique, CodeInUse, "Another unit, even a deactivated one, uses that code."),
        (UnitOfMeasureErrors.AlreadyActive, "The unit is already active", "The unit is not deactivated."),
        (UnitOfMeasureErrors.AlreadyInactive, "The unit is already deactivated", "The unit is already in the deactivated state."),
    ];

    private static (string Error, string Title, string Detail)[] ServiceCategories() =>
    [
        (ServiceCategoryErrors.NotFound, NotFoundTitle, "No service category has that code."),
        (ServiceCategoryErrors.CodeInvalid, "The category code is not valid", "It starts with a letter and has 2 to 50 letters, digits or underscores."),
        (ServiceCategoryErrors.CodeImmutable, "The code cannot be changed", "The code in the body must be the one of the category."),
        (ServiceCategoryErrors.CodeNotUnique, CodeInUse, "Another category, even a deactivated one, uses that code."),
        (ServiceCategoryErrors.AlreadyActive, "The category is already active", "The category is not deactivated."),
        (ServiceCategoryErrors.AlreadyInactive, "The category is already deactivated", "The category is already in the deactivated state."),
    ];

    private static (string Error, string Title, string Detail)[] TaxCatalogs() =>
    [
        (TaxCatalogErrors.NotFound, NotFoundTitle, "That country does not have that code in the catalogue."),
        .. TaxCatalog(TaxCatalogKind.TaxAffectationType.Errors, "tax affectation type"),
        .. TaxCatalog(TaxCatalogKind.DetractionCode.Errors, "detraction code"),
        (TaxCatalogErrors.RateInvalid, "The rate is not valid", "It goes from 0 to 100, with two decimals at most."),
        (TaxCatalogErrors.RatesOverlap, "The rate periods overlap", "Two rate periods cannot be in force on the same day."),
    ];

    private static (string Error, string Title, string Detail)[] TaxCatalog(TaxCatalogErrorSet errors, string noun) =>
    [
        (errors.CodeInvalid, "The code is not valid", "It starts with the country and a hyphen, such as PE-10, and only has letters, digits and hyphens."),
        (errors.OfficialCodeInvalid, "The official code is not valid", "It has 1 to 10 letters or digits."),
        (errors.CodeImmutable, "The code cannot be changed", $"The code in the body must be the one of the {noun}."),
        (errors.CodeNotUnique, CodeInUse, $"Another {noun}, even a deactivated one, uses that code."),
        (errors.OfficialCodeNotUnique, "The official code is already in use", $"Another {noun} of the country, even a deactivated one, has that official code."),
        (errors.AlreadyActive, "It is already active", $"The {noun} is not deactivated."),
        (errors.AlreadyInactive, "It is already deactivated", $"The {noun} is already in the deactivated state."),
        (errors.AlreadyVerified, "It is already verified", $"Nobody has changed the {noun} since it was checked against the official source."),
    ];

    private static (string Error, string Title, string Detail)[] Services() =>
    [
        (ServiceErrors.NotFound, NotFoundTitle, "The service, or the usage, tax treatment or assignment of it you indicated, does not exist."),
        (ServiceErrors.ApproverRequired, "You do not have permission", "The service has already been activated once: this change is made by someone who can approve."),
        (ServiceErrors.SelfApproval, "Another person decides the activation", "Whoever registered the service, edited its draft or requested its activation can neither approve nor reject it."),
        (ServiceErrors.CodeInvalid, "The service code is not valid", "It has 2 to 20 letters, digits or hyphens and does not start with a hyphen."),
        (ServiceErrors.CategoryUnknown, "The category does not exist", "No service category has that code."),
        (ServiceErrors.UnitUnknown, "The unit of measure does not exist", "No unit of measure has that code."),
        (ServiceErrors.ProfileUnknown, "The additional data profile does not exist", "No profile has that code."),
        (ServiceErrors.CodeNotUnique, CodeInUse, "Another service, even a discarded one, uses that code; codes are not reused."),
        (ServiceErrors.CategoryInactive, "The category is deactivated", "Choose an active category."),
        (ServiceErrors.UnitInactive, "The unit of measure is deactivated", "Choose an active unit."),
        (ServiceErrors.ProfileInactive, "The profile is deactivated", "Choose an active profile or none."),
        (ServiceErrors.UnitLocked, "The unit of measure can no longer change", "The service has already been activated once. Register another one with the new unit."),
        (ServiceErrors.ValidFromLocked, "The start of the validity can no longer change", "The service has already been activated once."),
        (ServiceErrors.NotDraft, "The service is not a draft", "The operation only applies to a draft."),
        (ServiceErrors.NotActive, "The service is not active", "The operation requires an active service."),
        (ServiceErrors.NotBlocked, "The service is not blocked", "Only a blocked service can be unblocked."),
        (ServiceErrors.Discontinued, "The service is discontinued", "A discontinued service is read-only."),
        (ServiceErrors.Discarded, "The service is discarded", "A discarded service is read-only."),
        (ServiceErrors.ActivationPending, "The service has a pending activation request", "Withdraw the request to edit the draft."),
        (ServiceErrors.ActivationNotRequested, "There is no activation request", "Request the activation of the draft first."),
        (ServiceErrors.RequirementsUnmet, "The service does not meet the activation requirements", "Check the requirements in unmetRequirements."),
    ];

    private static (string Error, string Title, string Detail)[] ServiceParts() =>
    [
        (ServiceErrors.SupplierRoleOnlyPurchase, "The supplier role only applies to purchases", "Remove requiredSupplierRoleTypeCode from the sale usage."),
        (ServiceErrors.SupplierRoleUnknown, "The role type does not exist", "That role type is not in the partner catalogue."),
        (ServiceErrors.CountryUnsupported, "The country has no tax catalogue", "There are no tax affectation types for that country yet."),
        (ServiceErrors.AffectationUnknown, "The tax affectation type does not exist", "No tax affectation type of that country has that code."),
        (ServiceErrors.DetractionUnknown, "The detraction code does not exist", "No detraction code of that country matches."),
        (ServiceErrors.UsageDuplicate, "The service already has that usage", "A service has at most one sale usage and one purchase usage."),
        (ServiceErrors.UsageLastOne, "It is the only usage of the service", "A service always keeps at least one usage."),
        (ServiceErrors.UsageWasActivated, "The usage has already been active", "It cannot be removed: block it."),
        (ServiceErrors.UsageAlreadyBlocked, "The usage is already blocked", "The usage is already in the blocked state."),
        (ServiceErrors.UsageNotBlocked, "The usage is not blocked", "The usage is already open."),
        (ServiceErrors.SupplierRoleInactive, "The role type is inactive", "Choose an active role type."),
        (ServiceErrors.AffectationInactive, "The tax affectation type is deactivated", "Choose an active one."),
        (ServiceErrors.DetractionInactive, "The detraction code is deactivated", "Choose an active one or none."),
        (ServiceErrors.TreatmentOverlap, "There is already a tax treatment on those dates", "End the one of that country first or choose other dates."),
        (ServiceErrors.TreatmentAlreadyEnded, "The tax treatment has already ended", "Its validity is over."),
        (ServiceErrors.AssignmentPartyUnknown, "The company does not exist", "No organisation has that identifier."),
        (ServiceErrors.AssignmentUnitUnknown, "The business unit does not exist", "No business unit has that code."),
        (ServiceErrors.AssignmentUnitNotAssigned, "The business unit is not assigned to the company", "It is not, or it does not count on the day the assignment starts."),
        (ServiceErrors.AssignmentUnitInactive, "The business unit is deactivated", "Choose an active business unit."),
        (ServiceErrors.AssignmentOverlap, "The usage is already assigned to that company and unit on those dates", "End that assignment first or choose other dates."),
        (ServiceErrors.AssignmentAlreadyEnded, "The assignment has already ended", "Add another one if it is used again."),
        (ServiceErrors.TreatmentLastCurrent, "It is the only current tax treatment of the usage", "Add the one that replaces it first, or block the usage."),
    ];

    private static (string Error, string Title, string Detail)[] Currencies() =>
    [
        (CurrencyErrors.NotFound, NotFoundTitle, "No currency in the catalog has that code."),
        (CurrencyErrors.CodeNotUnique, CodeInUse, "Another currency, even a deactivated one, uses that code."),
        (CurrencyErrors.NumericCodeNotUnique, "The numeric code is already in use", "Another currency, even a deactivated one, uses that numeric code."),
        (CurrencyErrors.InUse, "The currency is in use", "Remove it first from the regional settings of the countries that have it."),
        (CurrencyErrors.AlreadyActive, "The currency is already active", "The currency is not deactivated."),
        (CurrencyErrors.AlreadyInactive, "The currency is already deactivated", "The currency is already in the deactivated state."),
    ];

    private static (string Error, string Title, string Detail)[] ExternalSystems() =>
    [
        (ExternalSystemErrors.NotFound, NotFoundTitle, "No external system has that code."),
        (ExternalReferenceErrors.NotFound, NotFoundTitle, "No external reference has that identifier."),
        (ExternalSystemErrors.CodeInvalid, "The system code is not valid", "It starts with a letter and has between 2 and 50 letters, digits or underscores."),
        (ExternalSystemErrors.InternalCodeUnknown, "The code does not belong to a suite system", "INTERNAL is only for the acronyms of the suite; choose GROUP or CUSTOMER."),
        (ExternalSystemErrors.InstanceCodeInvalid, "The code of an instance is not valid", "It has up to 50 letters, digits, hyphens or underscores and starts with a letter or a digit."),
        (ExternalSystemErrors.ObjectTypeCodeInvalid, "The code of an object type is not valid", "It has up to 50 letters, digits, hyphens or underscores and starts with a letter or a digit."),
        (ExternalSystemErrors.AppliesToInvalid, "An object type applies to something unknown", "Use PARTY, ESTABLISHMENT, PARTY_ROLE or SERVICE."),
        (ExternalSystemErrors.EntryRemoved, "Instances and object types cannot be removed", "Send the ones it already has and deactivate those no longer used."),
        (ExternalSystemErrors.ObjectTypeRequired, "An active object type is missing", "An active system that accepts references needs at least one."),
        (ExternalSystemErrors.InstanceDuplicate, "An instance is repeated", "Each instance code appears only once."),
        (ExternalSystemErrors.ObjectTypeDuplicate, "An object type is repeated", "Each object type code appears only once."),
        (ExternalSystemErrors.CodeDuplicate, CodeInUse, "Another external system, even a deactivated one, uses that code."),
        (ExternalSystemErrors.AlreadyActive, "The system is already active", "The system is not deactivated."),
        (ExternalSystemErrors.AlreadyInactive, "The system is already deactivated", "The system is already in the deactivated state."),
        (ExternalReferenceErrors.SystemUnknown, "The external system does not exist", "It is not in the catalogue of external systems."),
        (ExternalReferenceErrors.SystemInactive, "The external system is deactivated", "It does not accept new codes. Reactivate it or choose another."),
        (ExternalReferenceErrors.SystemNotReferenceable, "The external system does not accept references", "Choose another one or allow it in the catalogue."),
        (ExternalReferenceErrors.InstanceRequired, "The system instance is missing", "The system declares instances: say which one the code belongs to."),
        (ExternalReferenceErrors.InstanceUnknown, "The system instance does not exist", "That system has no instance with that code."),
        (ExternalReferenceErrors.InstanceInactive, "The system instance is deactivated", "It does not accept new codes. Choose another instance."),
        (ExternalReferenceErrors.ObjectTypeUnknown, "The object type does not exist", "That system has no object type with that code."),
        (ExternalReferenceErrors.ObjectTypeInactive, "The object type is deactivated", "It does not accept new codes. Choose another object type."),
        (ExternalReferenceErrors.ObjectTypeNotApplicable, "The object type does not apply to what you are linking", "The system catalogue says which objects each type applies to."),
        (ExternalReferenceErrors.TargetNotFound, "What you want to link does not exist", "No partner, establishment or role of the tenant has that identifier."),
        (ExternalReferenceErrors.TargetNotActive, "It no longer accepts external references", "It is archived, merged, closed, terminated, discarded or discontinued."),
        (ExternalReferenceErrors.KeyDuplicate, "That external code is already in use", "It was already linked in MDM, even if it was unlinked later; a code is not reused."),
        (ExternalReferenceErrors.AlreadyUnlinked, "The reference is already unlinked", "Unlinking is final."),
    ];
}
