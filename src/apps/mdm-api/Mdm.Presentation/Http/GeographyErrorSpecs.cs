using System.Collections.Frozen;
using Mdm.Application.Geography.Imports.Queries;
using Mdm.Application.Geography.Queries;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Geography.Places;
using Mdm.Domain.Geography.PostalZones;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;

namespace Mdm.Presentation.Http;

/// <summary>Errores de los lugares (API-MDM-003 §7) y campo de cada código de validación.</summary>
internal static class GeographyErrorSpecs
{
    public static readonly FrozenDictionary<string, ProblemSpec> All = new Dictionary<string, ProblemSpec>
    {
        [DomainErrors.Geography.PlaceNotFound] = new(
            StatusCodes.Status404NotFound, "common.not_found", "Recurso no encontrado", "Ningún lugar tiene ese identificador o ese código."),
        [DomainErrors.Geography.SchemaNotDeclared] = new(
            StatusCodes.Status404NotFound,
            DomainErrors.Geography.SchemaNotDeclared,
            "El país no tiene niveles declarados",
            "El país existe, pero todavía no se cargaron sus divisiones."),
        [DomainErrors.Geography.CodeAmbiguous] = new(
            StatusCodes.Status409Conflict,
            DomainErrors.Geography.CodeAmbiguous,
            "El código es de más de un lugar",
            "Repite la consulta con scheme: elige uno de los de candidateSchemes."),
        [DomainErrors.Geography.NotTradeLocation] = new(
            StatusCodes.Status422UnprocessableEntity,
            DomainErrors.Geography.NotTradeLocation,
            "El lugar no es de comercio",
            "Ese lugar existe, pero no es un puerto ni otro lugar con UN/LOCODE."),
        [GeoImportErrors.NotFound] = new(
            StatusCodes.Status404NotFound, "common.not_found", "Recurso no encontrado", "Ninguna importación tiene ese identificador."),
        [GeoImportErrors.SourceUnknown] = Unprocessable(
            GeoImportErrors.SourceUnknown, "La fuente no existe", "sourceCode no es ninguna de las fuentes de MDM."),
        [GeoImportErrors.FileUnsupported] = Unprocessable(
            GeoImportErrors.FileUnsupported,
            "MDM no puede leer este archivo",
            "Hoy solo se importa la publicación UN/LOCODE de UNECE en CSV (formato UNLOCODE_CSV), suelta o en su zip."),
        [GeoImportErrors.DiffNotFound] = Unprocessable(
            GeoImportErrors.DiffNotFound, "Una diferencia no es de este lote", "No se guardó ninguna decisión: revisa los diffId y reintenta."),
        [GeoImportErrors.DuplicateFile] = Conflict(
            GeoImportErrors.DuplicateFile, "Ese archivo ya se subió", "Otro lote de la misma fuente tiene exactamente ese archivo, y volver a subirlo no cargaría nada que faltara."),
        [GeoImportErrors.NotReady] = Conflict(
            GeoImportErrors.NotReady, "El lote no está listo para revisar", "Espera a que esté en ReadyForReview; si falló, sube el archivo de nuevo."),
        [GeoImportErrors.AlreadyDecided] = Conflict(
            GeoImportErrors.AlreadyDecided, "El lote ya se decidió", "Alguien ya lo aprobó o lo rechazó."),
        [GeoImportErrors.NotReviewed] = Conflict(
            GeoImportErrors.NotReviewed, "Quedan diferencias por decidir", "Acepta o excluye todas las que piden decisión y vuelve a aprobar."),
        [GeoImportErrors.Stale] = Conflict(
            GeoImportErrors.Stale, "Los lugares cambiaron desde la revisión", "Rechaza este lote y sube el archivo otra vez para comparar con lo vigente."),
        [GeoImportErrors.SameActor] = Conflict(
            GeoImportErrors.SameActor, "Debe decidir otra persona", "Quien subió el archivo no puede aprobarlo ni rechazarlo."),
        [DomainErrors.Geography.PlaceHistorical] = Conflict(
            DomainErrors.Geography.PlaceHistorical, "El lugar ya no existe", "Dejó de existir por ley: se conserva, pero no cambia."),
        [PlaceNameErrors.NotFound] = Missing("El lugar no tiene ese nombre."),
        [PlaceNameErrors.Duplicate] = Conflict(PlaceNameErrors.Duplicate, "El lugar ya tiene ese nombre", "Es un nombre vigente de la misma clase y en el mismo idioma."),
        [PlaceNameErrors.AlreadyExpired] = Conflict(PlaceNameErrors.AlreadyExpired, "El nombre ya venció", "No tiene más cambios."),
        [PlaceNameErrors.OfficialNotExpirable] = Conflict(
            PlaceNameErrors.OfficialNotExpirable, "El nombre oficial no se vence", "Corrígelo, o propón una sucesión si cambió por ley."),
        [PlaceNameErrors.OfficialNotInLanguage] = Unprocessable(
            PlaceNameErrors.OfficialNotInLanguage, "No hay nombre oficial en ese idioma", "Solo se corrige un nombre oficial que el lugar ya tiene."),
        [PlaceNameErrors.PlaceTypeNotSupported] = Unprocessable(
            PlaceNameErrors.PlaceTypeNotSupported, "Este nombre no se corrige aquí", "El de un país y el de un puerto vienen de su fuente."),
        [SuccessionErrors.NotFound] = Missing("Ninguna sucesión tiene ese identificador."),
        [SuccessionErrors.ParticipantNotFound] = Missing("Ese participante no es de esta sucesión."),
        [SuccessionErrors.ReviewNotFound] = Missing("Esa dirección no está afectada por esta sucesión."),
        [SuccessionErrors.ParticipantsInvalid] = Unprocessable(
            SuccessionErrors.ParticipantsInvalid,
            "Los participantes no casan con el tipo",
            "Todos deben ser divisiones del mismo país y nivel, sin repetir, y con los papeles que pide el tipo de sucesión."),
        [SuccessionErrors.PendingReview] = Conflict(
            SuccessionErrors.PendingReview, "Un lugar ya está en otra sucesión", "Espera a que se rechace o se aplique, y vuelve a intentarlo."),
        [SuccessionErrors.SuccessorNotActive] = Conflict(SuccessionErrors.SuccessorNotActive, "Un lugar que queda no está activo", "Actívalo antes de aprobar."),
        [SuccessionErrors.AlreadyDecided] = Conflict(SuccessionErrors.AlreadyDecided, "La sucesión ya se decidió", "Alguien ya la aprobó o la rechazó."),
        [SuccessionErrors.SameActor] = Conflict(SuccessionErrors.SameActor, "Debe decidir otra persona", "Quien propuso la sucesión no puede aprobarla ni rechazarla."),
        [SuccessionErrors.ParticipantNotFailed] = Conflict(SuccessionErrors.ParticipantNotFailed, "Ese lugar no está en fallo", "Solo se reintenta uno que dejó de intentarse."),
        [SuccessionErrors.NotApproved] = Conflict(SuccessionErrors.NotApproved, "La sucesión no está aprobada", "Se decide sobre sus direcciones cuando se aprueba."),
        [SuccessionErrors.ParentNotFound] = Unprocessable(SuccessionErrors.ParentNotFound, "El padre no existe", "Ningún lugar tiene ese identificador."),
        [SuccessionErrors.ParentLevelInvalid] = Unprocessable(
            SuccessionErrors.ParentLevelInvalid,
            "Ese lugar no puede ser el padre",
            "El de una división es otro, del mismo país y del nivel inmediatamente superior; el de un puerto o una localidad, el país o una división."),
        [SuccessionErrors.ParentInactive] = Conflict(SuccessionErrors.ParentInactive, "El padre no está activo", "Elige uno activo, o reactívalo antes."),
        [PlaceErrors.AlreadyActive] = Conflict(PlaceErrors.AlreadyActive, "El lugar ya está activo", "No está desactivado."),
        [PlaceErrors.AlreadyInactive] = Conflict(PlaceErrors.AlreadyInactive, "El lugar ya está desactivado", "Reactívalo si vuelve a hacer falta."),
        [PlaceErrors.CountryMismatch] = Unprocessable(
            PlaceErrors.CountryMismatch, "El código es de otro país", "Las dos primeras letras deben ser las del país del lugar que lo contiene."),
        [PlaceErrors.Cycle] = Unprocessable(PlaceErrors.Cycle, "El lugar no puede colgar de sí mismo", "El padre elegido es el propio lugar o está dentro de él."),
        [PlaceErrors.NameDuplicate] = Conflict(PlaceErrors.NameDuplicate, "Ya hay un lugar con ese nombre", "El mismo padre tiene otro lugar que se llama igual."),
        [PlaceErrors.SchemeNotApplicable] = Unprocessable(
            PlaceErrors.SchemeNotApplicable, "Ese esquema no da códigos a este lugar", "Es de otro país o de otro tipo de lugar. Una localidad se registra sin código."),
        [PlaceErrors.CodeCurrentExists] = Conflict(PlaceErrors.CodeCurrentExists, "El lugar ya tiene un código en ese esquema", "Solo puede tener uno vigente."),
        [PlaceErrors.LadderMissing] = Conflict(
            DomainErrors.Geography.SchemaNotDeclared, "El país no tiene niveles declarados", "Sin ellos no se pueden registrar sus divisiones; sí localidades y puertos."),
        [PlaceErrors.FunctionDeprecated] = Unprocessable(
            PlaceErrors.FunctionDeprecated, "Esa función ya no se asigna", "BORDER_CROSSING solo se conserva en lo que ya la tenía de UNECE."),
        [SuccessionErrors.HasChildren] = Conflict(SuccessionErrors.HasChildren, "El lugar tiene otros dentro", "Resuelve antes los lugares que dependen de él."),
        [SuccessionErrors.SchemeUnknown] = Unprocessable(SuccessionErrors.SchemeUnknown, "El esquema no vale para este lugar", "No existe, está desactivado o el lugar no tiene un código en él que cambiar."),
        [SuccessionErrors.CodeInvalidFormat] = Unprocessable(SuccessionErrors.CodeInvalidFormat, "El código no tiene la forma de su esquema", "Revisa su longitud y sus caracteres."),
        [SuccessionErrors.CodeHierarchyMismatch] = Unprocessable(
            SuccessionErrors.CodeHierarchyMismatch, "El código no empieza por el de su padre", "En este esquema el código de un lugar empieza por el del que lo contiene."),
        [SuccessionErrors.CodeDuplicate] = Conflict(SuccessionErrors.CodeDuplicate, "Otro lugar tiene o tuvo ese código", "Un código es de un solo lugar para siempre."),
        [SuccessionErrors.TargetInvalid] = Unprocessable(
            SuccessionErrors.TargetInvalid, "El lugar elegido no vale", "Con Reassign, targetPlaceId debe ser un candidato; con Keep, no se envía."),
        [SuccessionErrors.AlreadyResolved] = Conflict(SuccessionErrors.AlreadyResolved, "Esa dirección ya se decidió", "La decisión no se repite."),
        [PostalZoneErrors.NotFound] = Missing("Ninguna zona postal tiene ese identificador."),
        [PostalZoneErrors.CodeDuplicate] = Conflict(PostalZoneErrors.CodeDuplicate, "El país ya tiene ese código postal", "Hay una zona vigente con ese código."),
        [PostalZoneErrors.AlreadyExpired] = Conflict(PostalZoneErrors.AlreadyExpired, "La zona postal ya venció", "No tiene más cambios."),
        [PostalZoneErrors.NotUsedByCountry] = Unprocessable(
            PostalZoneErrors.NotUsedByCountry, "MDM no sabe de códigos postales en ese país", "El país no los usa, o nadie declaró cómo son."),
        [PostalZoneErrors.InvalidFormat] = Unprocessable(PostalZoneErrors.InvalidFormat, "El código postal no tiene la forma de su país", "Mira postalCodePattern en sus niveles."),
        [PostalZoneErrors.PlaceCountryMismatch] = Unprocessable(PostalZoneErrors.PlaceCountryMismatch, "Un lugar es de otro país", "La zona y sus lugares son del mismo país."),
        [PostalZoneErrors.PlaceUnknown] = Unprocessable(PostalZoneErrors.PlaceUnknown, "Un lugar no existe", "Revisa los identificadores de placeIds."),
    }.ToFrozenDictionary(StringComparer.Ordinal);

    public static readonly FrozenDictionary<string, string> Fields = new Dictionary<string, string>
    {
        [PlaceQueryErrors.NameLength] = "name",
        [PlaceQueryErrors.NameMatchInvalid] = "nameMatch",
        [PlaceQueryErrors.SearchTooBroad] = "nameMatch",
        [PlaceQueryErrors.SchemeRequiresCode] = "scheme",
        [PlaceQueryErrors.CodeRequired] = "value",
        [PlaceQueryErrors.CodeTooLong] = "code",
        [PlaceQueryErrors.PathTooLong] = "pathPrefix",
        [PlaceQueryErrors.ParentInvalid] = "parentId",
        [PlaceQueryErrors.TypeInvalid] = "type",
        [PlaceQueryErrors.LevelInvalid] = "level",
        [PlaceQueryErrors.LevelRequiresCountry] = "level",
        [PlaceQueryErrors.UsableInvalid] = "usableForAddresses",
        [PlaceQueryErrors.ViewInvalid] = "view",
        [TradeLocationErrors.UnLocodeInvalid] = "unLocode",
        [TradeLocationErrors.FunctionInvalid] = "function",
        [TradeLocationErrors.UneceStatusInvalid] = "uneceStatus",
        [TradeLocationErrors.UsableInvalid] = "usableInTradeDocuments",
        [TradeLocationErrors.OriginInvalid] = "origin",
        [TradeLocationErrors.IncludeSitesInvalid] = "includeSites",
        [GeoImportValidation.FileRequired] = "file",
        [GeoImportValidation.MetadataRequired] = "metadata",
        [GeoImportValidation.SourceCodeInvalid] = "sourceCode",
        [GeoImportValidation.SourceVersionInvalid] = "sourceVersion",
        [GeoImportValidation.CutoffDateInvalid] = "dataCutoffDate",
        [GeoImportValidation.FormatInvalid] = "format",
        [GeoImportValidation.DecisionsCountInvalid] = "decisions",
        [GeoImportValidation.DecisionInvalid] = "decision",
        [GeoImportValidation.ReasonRequired] = "reason",
        [GeoImportValidation.KindInvalid] = "kind",
        [GeoImportValidation.RequiresDecisionInvalid] = "requiresDecision",
        [GeoImportValidation.ApplyStatusInvalid] = "applyStatus",
        [PlaceNameErrors.NameInvalid] = "name",
        [PlaceNameErrors.LanguageInvalid] = "languageCode",
        [PlaceNameErrors.KindInvalid] = "kind",
        [PlaceNameErrors.ValidToInvalid] = "validTo",
        [PlaceErrors.OfficialNameInvalid] = "officialName",
        [PlaceErrors.PlainNameInvalid] = "nameWithoutDiacritics",
        [PlaceErrors.ParentRequired] = "parentId",
        [PlaceErrors.PlaceTypeInvalid] = "type",
        [PlaceErrors.CanonicalCodeRequired] = "canonicalCode",
        [PlaceErrors.NewParentRequired] = "newParentId",
        [PlaceErrors.SchemeCodeRequired] = "schemeCode",
        [PlaceErrors.CodeValueRequired] = "value",
        [PlaceErrors.Alpha2Invalid] = "alpha2",
        [PlaceErrors.Alpha3Invalid] = "alpha3",
        [PlaceErrors.NumericInvalid] = "numeric",
        [PlaceErrors.EnglishNameInvalid] = "englishName",
        [PlaceErrors.FunctionsInvalid] = "functions",
        [PlaceErrors.StatusDateRequired] = "uneceStatusDate",
        [PlaceErrors.IataInvalid] = "iataCode",
        [PlaceErrors.PointInvalid] = "geoReference",
        [SuccessionErrors.TypeInvalid] = "type",
        [SuccessionErrors.LegalActInvalid] = "legalAct",
        [SuccessionErrors.EffectiveOnRequired] = "effectiveOn",
        [SuccessionErrors.NoteTooLong] = "note",
        [SuccessionErrors.ParticipantsCountInvalid] = "participants",
        [SuccessionErrors.RoleInvalid] = "role",
        [SuccessionErrors.ReviewStatusInvalid] = "reviewStatus",
        [SuccessionErrors.DecisionInvalid] = "decision",
        [PostalZoneErrors.CodeInvalid] = "code",
        [PostalZoneErrors.PlacesInvalid] = "placeIds",
        [PostalZoneErrors.CurrentOnlyInvalid] = "currentOnly",
    }.ToFrozenDictionary(StringComparer.Ordinal);

    private static ProblemSpec Missing(string detail) => new(StatusCodes.Status404NotFound, "common.not_found", "Recurso no encontrado", detail);

    private static ProblemSpec Conflict(string code, string title, string detail) => new(StatusCodes.Status409Conflict, code, title, detail);

    private static ProblemSpec Unprocessable(string code, string title, string detail) => new(StatusCodes.Status422UnprocessableEntity, code, title, detail);
}
