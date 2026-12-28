using FluentAssertions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;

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
    [InlineData("Inactive", "AI", "1", false)]
#pragma warning disable S107 // Los datos de cada caso.
    public void Un_codigo_sirve_en_documentos_si_esta_activo_aprobado_y_tiene_funcion_de_comercio(string place, string unece, string functions, bool expected) =>
#pragma warning restore S107
        UnLocode.IsUsableInTradeDocuments(GeographyLiterals.Find<PlaceStatus>(place)!, GeographyLiterals.Find<UneceStatus>(unece)!, functions).Should().Be(expected);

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

    [Fact]
    public void Antes_de_calcular_las_diferencias_no_hay_nada_que_decidir()
    {
        Batch(ImportStatus.Parsing).RecordDecisions(1).Error.Should().Be(GeoImportErrors.NotReady);
        Batch(ImportStatus.Received).Approve(ByOther, isStale: false).Error.Should().Be(GeoImportErrors.NotReady);
        Batch(ImportStatus.Failed).Reject(ByOther).IsFailure.Should().BeTrue();
    }
}
