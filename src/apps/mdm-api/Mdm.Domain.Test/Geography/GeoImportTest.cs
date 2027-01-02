using FluentAssertions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;

namespace Mdm.Domain.Test.Geography;

/// <summary>Cuándo un UN/LOCODE sirve en un documento y qué admite cada momento de un lote de importación.</summary>
public sealed class GeoImportTest
{
    private static readonly ImportResolution ByOther = new("bruno", DateTimeOffset.UnixEpoch, "Revisado");

    private static GeoImport Batch(ImportStatus status, int pending = 0) =>
        GeoImport.Load(new GeoImportState(Guid.NewGuid(), status, "ana", 4) { PendingDecisions = pending });

    [Theory]
    [InlineData("Active", "AI", "1", true)]
    [InlineData("Active", "AI", "B4", true)]
    [InlineData("Active", "AI", "B", false)]
    [InlineData("Active", "AI", "0", false)]
    [InlineData("Active", "RQ", "1", false)]
    [InlineData("Active", "XX", "1", false)]
    [InlineData("Active", "RR", "1", false)]
    [InlineData("Active", "QQ", "1", false)]
    [InlineData("Active", "UR", "1", false)]
    [InlineData("Active", null, "1", false)]
    [InlineData("Inactive", "AI", "1", false)]
#pragma warning disable S107 // Los datos de cada caso.
    public void Un_codigo_sirve_en_documentos_si_esta_activo_aprobado_y_tiene_funcion_de_comercio(string place, string? unece, string functions, bool expected) =>
#pragma warning restore S107
        UnLocode.IsUsableInTradeDocuments(GeographyLiterals.Find<PlaceStatus>(place)!, GeographyLiterals.Find<UneceStatus>(unece), functions).Should().Be(expected);

    [Fact]
    public void Las_funciones_se_leen_por_su_caracter_y_una_desconocida_falla()
    {
        TradeFunction.NamesOf("41B").Should().Equal("SEAPORT", "AIRPORT", "BORDER_CROSSING");
        TradeFunction.Find('9').Should().BeNull();
        var act = () => TradeFunction.NamesOf("9");
        act.Should().Throw<InvalidOperationException>();
    }

    [Fact]
    public void Aprobar_exige_todo_decidido_y_sube_la_version()
    {
        var batch = Batch(ImportStatus.ReadyForReview, pending: 2);

        batch.Approve(ByOther, isStale: false).Error.Should().Be(GeoImportErrors.NotReviewed);
        batch.RecordDecisions(2).IsSuccess.Should().BeTrue();
        batch.Approve(ByOther, isStale: true).Error.Should().Be(GeoImportErrors.Stale);
        batch.Approve(ByOther, isStale: false).IsSuccess.Should().BeTrue();

        batch.State.Should().Match<GeoImportState>(s => s.Status == ImportStatus.Approved && s.Version == 6 && s.Resolution == ByOther);
        batch.PersistedVersion.Should().Be(4);
        batch.Reject(ByOther).Error.Should().Be(GeoImportErrors.AlreadyDecided);
        batch.RecordDecisions(1).Error.Should().Be(GeoImportErrors.AlreadyDecided);
    }

    [Fact]
    public void Quien_subio_el_archivo_no_lo_aprueba_ni_lo_rechaza()
    {
        var own = ByOther with { DecidedBy = "ana" };

        Batch(ImportStatus.ReadyForReview).Approve(own, isStale: false).Error.Should().Be(GeoImportErrors.SameActor);
        Batch(ImportStatus.ReadyForReview).Reject(own).Error.Should().Be(GeoImportErrors.SameActor);
        Batch(ImportStatus.ReadyForReview).Reject(ByOther).IsSuccess.Should().BeTrue();
    }

    private static ImportUpload Upload => new("UNLOCODE", "2026-1", new DateOnly(2026, 6, 30))
    {
        Format = ImportFormat.UnlocodeCsv,
        CountryCode = "PE",
        File = ImportFile.Create("unlocode.csv", [1, 2, 3]),
    };

    [Fact]
    public void Un_lote_nace_recibido_con_su_archivo_y_la_huella_de_su_contenido()
    {
        var import = GeoImport.Upload(Upload, ActorId.Create("ana")).Value;

        import.State.Should().Match<GeoImportState>(s => s.Status == ImportStatus.Received && s.UploadedBy == "ana" && s.Version == 1 && s.Id != Guid.Empty);
        import.PersistedVersion.Should().Be(0);
        import.Submitted!.File.Sha256.Should().Equal(System.Security.Cryptography.SHA256.HashData([1, 2, 3]));
        Batch(ImportStatus.Received).Submitted.Should().BeNull();
    }

    public static TheoryData<string, ImportUpload> Malformed => new()
    {
        { GeoImportErrors.FileRequired, Upload with { File = ImportFile.Create("vacio.csv", []) } },
        { GeoImportErrors.FileRequired, Upload with { File = ImportFile.Create(string.Empty, [1]) } },
        { GeoImportErrors.FileRequired, Upload with { File = ImportFile.Create(new string('a', 261), [1]) } },
        { DomainErrors.Validation.SourceCodeInvalid, Upload with { SourceCode = " " } },
        { DomainErrors.Validation.SourceCodeInvalid, Upload with { SourceCode = new string('A', 21) } },
        { DomainErrors.Validation.SourceVersionInvalid, Upload with { SourceVersion = string.Empty } },
        { DomainErrors.Validation.SourceVersionInvalid, Upload with { SourceVersion = new string('1', 51) } },
        { GeoImportErrors.CutoffDateInvalid, Upload with { DataCutoffDate = default } },
        { GeoImportErrors.FormatInvalid, Upload with { Format = null! } },
        { PartyErrors.Validation.CountryCodeInvalid, Upload with { CountryCode = "ZZ" } },

        // Con varios a la vez, responde el primero en el orden de siempre: archivo, fuente, edición, fecha, formato y país.
        { GeoImportErrors.FileRequired, new ImportUpload(string.Empty, string.Empty, default) { Format = null!, CountryCode = "ZZ", File = ImportFile.Create("a", []) } },
        { DomainErrors.Validation.SourceCodeInvalid, new ImportUpload(string.Empty, string.Empty, default) { Format = null!, CountryCode = "ZZ", File = Upload.File } },
        { DomainErrors.Validation.SourceVersionInvalid, Upload with { SourceVersion = string.Empty, DataCutoffDate = default, Format = null! } },
        { GeoImportErrors.CutoffDateInvalid, Upload with { DataCutoffDate = default, Format = null!, CountryCode = "ZZ" } },
        { GeoImportErrors.FormatInvalid, Upload with { Format = null!, CountryCode = "ZZ" } },
    };

    [Theory]
    [MemberData(nameof(Malformed), DisableDiscoveryEnumeration = true)]
    public void Una_subida_mal_descrita_no_nace(string error, ImportUpload upload) =>
        GeoImport.Upload(upload, ActorId.Create("ana")).Error.Should().Be(error);

    [Fact]
    public void Un_lote_con_algo_sin_aplicar_termina_con_errores_y_uno_fallido_guarda_su_motivo()
    {
        var clean = Batch(ImportStatus.Applying);
        clean.RecordApplied(3, 0);
        clean.FinishApplying();
        var partial = Batch(ImportStatus.Applying);
        partial.RecordApplied(3, 0);
        partial.RecordApplied(1, 1);
        partial.FinishApplying();
        var failed = Batch(ImportStatus.Parsing);
        failed.FailComparing("Ilegible");
        var ready = Batch(ImportStatus.Parsing);
        ready.FinishComparing(7);

        clean.Status.Should().Be(ImportStatus.Applied);
        partial.State.Should().Match<GeoImportState>(s => s.Status == ImportStatus.AppliedWithErrors && s.AppliedCount == 4 && s.FailedCount == 1 && s.Version == 7);
        failed.State.Should().Match<GeoImportState>(s => s.Status == ImportStatus.Failed && s.FailureReason == "Ilegible");
        ready.State.Should().Match<GeoImportState>(s => s.Status == ImportStatus.ReadyForReview && s.PendingDecisions == 7);
    }

    [Fact]
    public void Antes_de_calcular_las_diferencias_no_hay_nada_que_decidir()
    {
        Batch(ImportStatus.Parsing).RecordDecisions(1).Error.Should().Be(GeoImportErrors.NotReady);
        Batch(ImportStatus.Received).Approve(ByOther, isStale: false).Error.Should().Be(GeoImportErrors.NotReady);
        Batch(ImportStatus.Failed).Reject(ByOther).IsFailure.Should().BeTrue();
    }
}
