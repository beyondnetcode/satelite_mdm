using System.Collections.Frozen;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

namespace Mdm.Presentation.Http;

/// <summary>
/// Errores de Party (API-MDM-002): 404, 409 y 422. El <c>code</c> público es el mismo del dominio. Los <c>validation.*</c> de forma
/// no están aquí: son 400 por su prefijo.
/// </summary>
internal static class PartyErrorSpecs
{
    public static readonly FrozenDictionary<string, ProblemSpec> All = Build().ToFrozenDictionary(s => s.Key, s => s.Value, StringComparer.Ordinal);

    /// <summary>Campo al que se atribuye cada código de validación.</summary>
    public static readonly FrozenDictionary<string, string> Fields = new Dictionary<string, string>
    {
        [PartyErrors.Validation.TypeInvalid] = "type",
        [PartyErrors.Validation.LegalNameRequired] = "legalName",
        [PartyErrors.Validation.LegalNameTooLong] = "legalName",
        [PartyErrors.Validation.TradeNameTooLong] = "tradeName",
        [PartyErrors.Validation.CountryCodeInvalid] = "countryCode",
        [PartyErrors.Validation.SchemeCodeRequired] = "schemeCode",
        [PartyErrors.Validation.SchemeCodeTooLong] = "schemeCode",
        [PartyErrors.Validation.IdentifierValueRequired] = "value",
        [PartyErrors.Validation.IdentifierValueTooLong] = "value",
        [PartyErrors.Validation.RoleTypeCodeRequired] = "roleTypeCode",
        [PartyErrors.Validation.RoleTypeCodeTooLong] = "roleTypeCode",
        [PartyErrors.Validation.RolesTooMany] = "roles",
        [PartyErrors.Validation.DateInvalid] = "asOf",
        [PartyErrors.Validation.ValidToBeforeValidFrom] = "validTo",
        [PartyErrors.Validation.ValidToAfterCurrentValidTo] = "validTo",
        [PartyErrors.Validation.ReplacesPrimaryRequiresPrimary] = "replacesPrimary",
        [PartyErrors.Validation.ValidFromNotAfterPrimary] = "validFrom",
        [PartyErrors.Validation.ClassificationValueRequired] = "value",
        [PartyErrors.Validation.ClassificationValueTooLong] = "value",
        [PartyErrors.Validation.KindCodeRequired] = "kindCode",
        [PartyErrors.Validation.KindCodeTooLong] = "kindCode",
        [PartyErrors.Validation.TaxEstablishmentCodeInvalid] = "taxEstablishmentCode",
        [PartyErrors.Validation.AddressRequired] = "address",
        [PartyErrors.Validation.LocationIdInvalid] = "locationId",
        [PartyErrors.Validation.AddressOrLocation] = "locationId",
        [AddressErrors.Validation.Line1Required] = "address.line1",
        [AddressErrors.Validation.Line1TooLong] = "address.line1",
        [AddressErrors.Validation.TextTooLong] = "address",
        [PartyErrors.Validation.UbigeoInvalid] = "address.ubigeo",
        [PartyErrors.Validation.UbigeoRequiresPe] = "address.ubigeo",
        [PartyErrors.Validation.ProvinceRequiresPlace] = "address.province",
        [AddressErrors.Validation.GeoPlaceIdInvalid] = "address.geoPlaceId",
        [AddressErrors.Validation.LocalityRequired] = "address.localityText",
        [AddressErrors.Validation.AdministrativeAreaRequired] = "address.administrativeAreaText",
        [AddressErrors.Validation.PostalCodeRequired] = "address.postalCode",
        [PartyErrors.Validation.PurposeCodeInvalid] = "purposes",
        [PartyErrors.Validation.PurposesDuplicate] = "purposes",
        [PartyListErrors.RoleTypeCodesTooMany] = "roleTypeCode",
        [PartyListErrors.IdentifierFilterIncomplete] = "identifierValue",
        [PartyListErrors.PaginationModeConflict] = "page",
        [PartyListErrors.PageTooDeep] = "page",
        [PartyListErrors.CursorInvalid] = "cursor",
        [PartyListErrors.LimitInvalid] = "limit",
        [PartyListErrors.IncludeInvalid] = "include",
        [PartyListErrors.RoleSyncNotSupported] = "updatedSince",
        [PartyListErrors.BusinessUnitCodesTooMany] = "businessUnitCode",
    }.ToFrozenDictionary(StringComparer.Ordinal);

    private static readonly string[] RequiredFilters =
        ["search", "roleTypeCode", "businessUnitCode", "status", "type", "countryCode", "schemeCode", "identifierValue", "updatedSince"];

    /// <summary>El límite que se pasó, para que el cliente lo corrija sin leer el texto (ADR-0283).</summary>
    public static IEnumerable<KeyValuePair<string, object>> LimitsOf(string error) => error switch
    {
        PartyListErrors.FilterRequired => [new("requiredFilters", RequiredFilters)],
        PartyListErrors.LimitOutOfRange => [new("maxLimit", 200)],
        PartyListErrors.RangeExceeded => [new("maxDays", 31)],
        _ => [],
    };

    private static IEnumerable<KeyValuePair<string, ProblemSpec>> Build() =>
    [
        new(PartyErrors.NotFound, new ProblemSpec(
            StatusCodes.Status404NotFound, "common.not_found", "Recurso no encontrado", "El socio de negocio, o la parte suya que se indica, no existe.")),
        new(PartyErrors.TenantCompanyNotFound, new ProblemSpec(
            StatusCodes.Status404NotFound, "common.not_found", "Recurso no encontrado", "El tenant no tiene una empresa vinculada.")),
        .. Unprocessable(),
        .. Conflicts(),
    ];

    private static IEnumerable<KeyValuePair<string, ProblemSpec>> Unprocessable() => new (string Code, string Title, string Detail)[]
    {
        (PartyErrors.PersonNotSupported, "Todavía no se admiten personas", "El alta de personas espera la decisión sobre datos personales. Registra una organización."),
        (PartyErrors.LocationNotSupported, "Todavía no se admite la ubicación", "La ubicación propia del socio todavía no se guarda; la de sus sedes, sí. Envía el alta sin location."),
        (PartyErrors.SchemeUnknown, "El esquema de identificador no existe", "Ese esquema no existe, está inactivo o es de otro país."),
        (PartyErrors.SchemeNotAllowed, "El esquema no admite este tipo de socio", "Elige un esquema admitido para el tipo de socio."),
        (PartyErrors.IdentifierFormat, "El identificador no tiene el formato esperado", "El valor no cumple el largo o el patrón de su esquema."),
        (PartyErrors.IdentifierCheckDigit, "El dígito verificador no coincide", "Revisa el número: su dígito verificador no es correcto."),
        (PartyErrors.RoleTypeUnknown, "El tipo de rol no existe", "Ese tipo de rol no está en el catálogo."),
        (PartyErrors.RoleTypeNotAllowed, "El rol no admite este tipo de socio", "Elige un rol admitido para el tipo de socio."),
        (PartyErrors.RoleCompanyInvalid, "La empresa del rol no es válida", "Debe ser otro socio del tenant con el rol de empresa del grupo vigente."),
        (PartyErrors.RoleCompanyNotAllowed, "Este rol no admite empresa", "El rol de empresa del grupo vale para todo el tenant."),
        (PartyErrors.ClassificationSchemeUnknown, "La clasificación no existe", "Ese esquema de clasificación no está activo en el catálogo."),
        (PartyErrors.ClassificationValueUnknown, "El valor de la clasificación no existe", "Ese valor no está activo en su esquema."),
        (PartyErrors.EstablishmentKindUnknown, "El tipo de sede no existe", "Ese tipo de sede no está activo en el catálogo."),
        (PartyErrors.EstablishmentKindNotSupported, "El tipo de sede ya no se usa", "Elige otro tipo; solo lo conservan las sedes que ya lo tenían."),
        (PartyErrors.EstablishmentLocationNotFound, "La ubicación de la sede no existe", "Ninguna ubicación del tenant tiene ese identificador."),
        (PartyErrors.EstablishmentLocationNotUsable, "La ubicación no admite usos nuevos", "Está desactivada o fuera de su vigencia: elige otra o actívala."),
        (PartyErrors.EstablishmentLocationWithoutAddress, "La ubicación no tiene dirección", "Una sede necesita dirección postal: complétala en la ubicación."),
        (PartyErrors.EstablishmentLocationRequired, "La sede ya tiene ubicación", "Corrige la dirección en su ubicación o elige otra; no vuelve a tener una dirección propia."),
        (PartyErrors.TenantCompanyPartyNotFound, "El socio elegido no existe", "Ningún socio del tenant tiene ese identificador."),
        (PartyErrors.TenantCompanyPartyNotEligible, "El socio no puede ser la empresa del tenant", "Debe ser una organización activa con el rol de empresa del grupo vigente."),
        (AddressErrors.CountryUnknown, "El país de la dirección no está activo", "Elige un país activo del maestro."),
        (AddressErrors.PlaceNotFound, "El lugar de la dirección no existe", "Ningún lugar de Geografía tiene ese identificador."),
        (AddressErrors.PlaceNotActive, "El lugar de la dirección no está activo", "Elige un lugar activo del mismo país."),
        (AddressErrors.PlaceNotAddressLevel, "El lugar no sirve de dirección", "Elige un lugar del último nivel del país; en el Perú, un distrito."),
        (AddressErrors.PlaceCountryMismatch, "El lugar es de otro país", "El lugar de geoPlaceId debe ser del país de countryCode."),
        (AddressErrors.PlaceRequired, "Falta el lugar de la dirección", "El país tiene sus divisiones cargadas: envía geoPlaceId."),
        (AddressErrors.TextMismatch, "Los textos no son los del lugar", "Con geoPlaceId, los nombres y el código se leen del lugar: no los envíes."),
        (PartyListErrors.FilterRequired, "Falta un filtro", "Indica al menos uno de los filtros de requiredFilters."),
        (PartyListErrors.LimitOutOfRange, "El límite está fuera de rango", "limit va de 1 a maxLimit."),
        // El listado de sucesiones usa este mismo código: el texto vale para los dos.
        (PartyListErrors.RangeExceeded, "El periodo es demasiado largo", "Pide como mucho los días de maxDays, o acota más la consulta."),
    }.Select(s => new KeyValuePair<string, ProblemSpec>(s.Code, new ProblemSpec(StatusCodes.Status422UnprocessableEntity, s.Code, s.Title, s.Detail)));

    private static IEnumerable<KeyValuePair<string, ProblemSpec>> Conflicts() => new (string Code, string Title, string Detail)[]
    {
        (PartyErrors.CodeNotUnique, "El código ya está en uso", "Otro socio, aunque esté archivado, usa ese código; los códigos no se reutilizan."),
        (PartyErrors.Archived, "El socio está archivado", "Un socio archivado es de solo lectura."),
        (PartyErrors.Merged, "El socio está fusionado", "Un socio fusionado es de solo lectura."),
        (PartyErrors.AlreadyActive, "El socio ya está activo", "El socio no está suspendido."),
        (PartyErrors.AlreadySuspended, "El socio ya está suspendido", "El socio ya se encuentra suspendido."),
        (PartyErrors.NotActive, "El socio no está activo", "La operación exige un socio activo."),
        (PartyErrors.IdentifierDuplicate, "El identificador ya está registrado", "Otro socio del tenant, en cualquier estado, tiene o tuvo ese identificador."),
        (PartyErrors.PrimaryExists, "Ya hay un identificador principal", "Para cambiarlo, envía replacesPrimary."),
        (PartyErrors.PrimaryRequired, "El identificador principal no se puede vencer", "Añade otro principal que lo reemplace."),
        (PartyErrors.FiscalRequired, "Hace falta un identificador fiscal", "Una empresa del grupo conserva siempre un identificador fiscal vigente."),
        (PartyErrors.IdentifierAlreadyExpired, "El identificador ya está vencido", "Su vigencia ya terminó."),
        (PartyErrors.RoleFiscalRequired, "El rol exige un identificador fiscal", "Añade un identificador fiscal vigente antes de asignar el rol."),
        (PartyErrors.RoleOverlap, "El rol ya está asignado en esas fechas", "Coincide con el mismo rol para la misma empresa o para todo el tenant."),
        (PartyErrors.RoleAlreadyActive, "El rol ya está activo", "El rol no está suspendido."),
        (PartyErrors.RoleAlreadySuspended, "El rol ya está suspendido", "El rol ya se encuentra suspendido."),
        (PartyErrors.RoleTerminated, "El rol está terminado", "Terminar es definitivo: asigna el rol de nuevo."),
        (PartyErrors.RoleTypeInactive, "El tipo de rol está inactivo", "Un tipo inactivo no se asigna."),
        (PartyErrors.ClassificationOverlap, "Ya hay una clasificación en esas fechas", "Para cambiar la vigente, envía replacesCurrent."),
        (PartyErrors.ClassificationAlreadyEnded, "La clasificación ya terminó", "La clasificación ya tiene fecha de fin."),
        (PartyErrors.EstablishmentCodeNotUnique, "El código de la sede ya está en uso", "Otra sede del socio, aunque esté cerrada, usa ese código."),
        (PartyErrors.PrincipalExists, "Ya hay una sede principal", "Quita la marca a la sede principal actual."),
        (PartyErrors.PurposeDefaultExists, "Ya hay una sede por omisión para ese uso", "Solo una sede activa puede ser la propuesta para cada uso."),
        (PartyErrors.EstablishmentAlreadyActive, "La sede ya está activa", "La sede no está desactivada."),
        (PartyErrors.EstablishmentAlreadyInactive, "La sede ya está desactivada", "La sede ya se encuentra desactivada."),
        (PartyErrors.EstablishmentClosed, "La sede está cerrada", "El cierre es definitivo: una sede cerrada no se modifica ni se reactiva."),
    }.Select(s => new KeyValuePair<string, ProblemSpec>(s.Code, new ProblemSpec(StatusCodes.Status409Conflict, s.Code, s.Title, s.Detail)));
}
