namespace Mdm.Application.Test.Geography;

using System.IO.Compression;
using System.Text;
using FluentAssertions;
using Mdm.Application.Geography.Imports;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;

/// <summary>Leer la publicación UN/LOCODE y compararla con lo que MDM ya tiene.</summary>
public sealed class UnLocodeImportTest
{
    private const string Header = "Change,Country,Location,Name,NameWoDiacritics,Subdivision,Status,Function,Date,IATA,Coordinates,Remarks\n";
    private static readonly PublishedPort Callao = new("PECLL", "Callao", "14", "AI") { StatusDate = new DateOnly(2004, 1, 1), Latitude = -12.05m, Longitude = -77.15m };
    private static readonly HashSet<string> Countries = ["PE", "CL", "BR"];

    private static UnLocodeContent Read(string text) => UnLocodeFile.Read(Encoding.UTF8.GetBytes(text));

    private static List<PlannedDiff> Compare(string csv, IEnumerable<KnownPort> known, string? country = null) =>
        [.. UnLocodeComparison.Compare(Read(csv), new ImportScope(known.ToDictionary(k => k.Port.Code), Countries, country))];

    private static KnownPort Known(PublishedPort port, bool isActive = true, bool isManual = false) => new(Guid.NewGuid(), 3, port, isActive, isManual);

    private static byte[] Zip(params (string Name, string Text)[] files)
    {
        using var buffer = new MemoryStream();
        using (var zip = new ZipArchive(buffer, ZipArchiveMode.Create))
        {
            foreach (var (name, text) in files)
            {
                using var entry = zip.CreateEntry(name).Open();
                entry.Write(Encoding.UTF8.GetBytes(text));
            }
        }

        return buffer.ToArray();
    }

    [Fact]
    public void Lee_un_lugar_con_sus_funciones_fecha_y_coordenadas()
    {
        var content = Read(Header + ",PE,,.PERU,,,,,,,,\n,PE,CLL,Callao,Callao,CAL,AI,1--4----,0401,,1203S 07709W,\n=,PE,,Callao = El Callao,,,,,,,,\n");

        content.Failure.Should().BeNull();
        content.Lines.Should().ContainSingle().Which.Should().Be(new UnLocodeLine(3, "PECLL", Callao, null));
    }

    [Fact]
    public void Admite_comillas_nombres_con_tilde_latin1_y_el_nombre_sin_diacriticos_solo_si_difiere()
    {
        var csv = ",BR,SSZ,\"Santos, \"\"Porto\"\"\",Santos,SP,AI,1-------,8501,SSZ,,\n,BR,SAO,São Paulo,Sao Paulo,SP,AI,1-------,,,,\n";

        var lines = UnLocodeFile.Read(Encoding.Latin1.GetBytes(csv)).Lines;

        lines[0].Port.Should().Match<PublishedPort>(p => p.Name == "Santos, \"Porto\"" && p.PlainName == "Santos" && p.Iata == "SSZ" && p.StatusDate == new DateOnly(1985, 1, 1) && p.Latitude == null);
        lines[1].Port.Should().Match<PublishedPort>(p => p.Name == "São Paulo" && p.PlainName == null && p.StatusDate == null);
    }

    [Theory]
    [InlineData(",PE,CL1,Callao,Callao,,AI,1,,,,", "forma")]
    [InlineData(",PE,CLL,,,,AI,1,,,,", "nombre")]
    [InlineData(",PE,CLL,Callao,Callao,,ZZ,1,,,,", "estado")]
    [InlineData(",PE,CLL,Callao,Callao,,AI,9,,,,", "función")]
    public void Una_linea_ilegible_se_anota_y_no_detiene_a_las_demas(string bad, string reason)
    {
        var lines = Read(bad + "\n,PE,PAI,Paita,Paita,,AI,1,,,,\n").Lines;

        lines[0].Should().Match<UnLocodeLine>(l => l.Port == null && l.Error!.Contains(reason));
        lines[1].Port!.Code.Should().Be("PEPAI");
    }

    [Fact]
    public void Un_lugar_que_unece_va_a_retirar_se_carga_con_el_estado_que_no_sirve_en_documentos()
    {
        var port = Read("X,BR,CXF,Capixaba FPSO,Capixaba FPSO,ES,RL,1-------,0907,,,\n").Lines[0].Port!;

        port.Status.Should().Be("XX");
        UnLocode.IsUsableInTradeDocuments(PlaceStatus.Active, UneceStatus.Xx, port.Functions).Should().BeFalse();
    }

    [Fact]
    public void Un_codigo_repetido_solo_vale_la_primera_vez() =>
        Read(",PE,PAI,Paita,Paita,,AI,1,,,,\n,PE,PAI,Otro,Otro,,AI,1,,,,\n").Lines[1].Error.Should().Contain("repetido");

    [Fact]
    public void Del_zip_lee_las_partes_y_no_las_subdivisiones()
    {
        var zip = Zip(
            ("2026-1 UNLOCODE CodeListPart2.csv", ",PE,PAI,Paita,Paita,,AI,1,,,,\n"),
            ("2026-1 UNLOCODE CodeListPart1.csv", ",CL,VAP,Valparaiso,Valparaiso,,AI,1,,,,\n"),
            ("2026-1 SubdivisionCodes.csv", ",PE,LIM,Lima,Lima,,AI,1,,,,\n"));

        UnLocodeFile.Read(zip).Lines.Select(l => (l.Number, l.Code)).Should().Equal((1, "CLVAP"), (2, "PEPAI"));
    }

    [Fact]
    public void Un_archivo_que_no_es_la_publicacion_no_se_lee()
    {
        Read("a,b,c\n1,2,3\n").Failure.Should().Contain("ninguna línea");
        UnLocodeFile.Read(Zip(("leeme.txt", "hola"))).Failure.Should().Contain("zip");
        UnLocodeFile.Read([(byte)'P', (byte)'K', 3, 4, 9, 9]).Failure.Should().Contain("dañado");
    }

    [Fact]
    public void Lo_igual_no_es_una_diferencia_y_lo_nuevo_no_pide_decision()
    {
        var diffs = Compare(",PE,CLL,Callao,Callao,CAL,AI,1--4----,0401,,1203S 07709W,\n,PE,PAI,Paita,Paita,,AI,1,,,,\n", [Known(Callao)]);

        diffs.Should().ContainSingle().Which.Should().Match<PlannedDiff>(d => d.Kind == DiffKind.Added && d.Code == "PEPAI" && !d.RequiresDecision && d.LineNumber == 2);
    }

    [Theory]
    [InlineData("Puerto del Callao", "14", true, false, "officialName")]
    [InlineData("Callao", "1", true, false, null)]
    [InlineData("Callao", "14", false, false, "status")]
    [InlineData("Callao", "14", true, true, "origin")]
#pragma warning disable S107 // Los datos de cada caso.
    public void Un_cambio_de_nombre_de_estado_o_de_origen_pide_decision(string name, string functions, bool isActive, bool isManual, string? sensitive)
#pragma warning restore S107
    {
        var known = Known(Callao with { Name = name, Functions = functions }, isActive, isManual);

        var diff = Compare(",PE,CLL,Callao,Callao,CAL,AI,1--4----,0401,,1203S 07709W,\n", [known]).Should().ContainSingle().Subject;

        diff.RequiresDecision.Should().Be(sensitive is not null);
        diff.After!.Keys.Should().Equal(sensitive ?? "functions");
        diff.Target.Should().Be(known);
    }

    [Fact]
    public void Un_puerto_desactivado_bajo_una_division_desactivada_se_anota_y_no_sale_como_cambio()
    {
        const string Csv = ",PE,CLL,Callao,Callao,CAL,AI,1--4----,0401,,1203S 07709W,\n";
        var closed = Known(Callao, isActive: false) with { IsParentActive = false };

        var diff = Compare(Csv, [closed]).Should().ContainSingle().Subject;

        diff.Should().Match<PlannedDiff>(d => d.Kind == DiffKind.Error && d.Code == "PECLL" && d.LineNumber == 1 && !d.RequiresDecision && d.Target == null);
        diff.Error.Should().Contain("desactivado");
        Compare(Csv, [closed with { IsParentActive = true }]).Should().ContainSingle().Which.Kind.Should().Be(DiffKind.Changed, "con la división activa se propone reactivarlo");
    }

    [Fact]
    public void Solo_se_propone_retirar_en_los_paises_que_trae_el_archivo()
    {
        var manual = Known(Callao with { Code = "PEMAN" }, isManual: true);
        var illegible = Known(Callao with { Code = "PEILO" });
        var chile = Known(Callao with { Code = "CLVAP" });

        var diffs = Compare(",PE,PAI,Paita,Paita,,AI,1,,,,\n,PE,ILO,,,,AI,1,,,,\n", [Known(Callao), manual, illegible, chile]);

        diffs.Where(d => d.Kind == DiffKind.Removed).Should().ContainSingle()
            .Which.Should().Match<PlannedDiff>(d => d.Code == "PECLL" && d.RequiresDecision && d.LineNumber == 0);
    }

    [Theory]
    [InlineData("RR")]
    [InlineData("QQ")]
    [InlineData("UR")]
    [InlineData(null)]
    public void Un_lugar_rechazado_sin_verificar_sin_aprobar_o_sin_estado_se_carga_como_lo_publica_UNECE(string? status)
    {
        var csv = $",PE,CLL,Callao,Callao,CAL,{status},1--4----,0401,,1203S 07709W,\n,PE,PAI,Paita,Paita,,{status},1,,,,\n";

        var diffs = Compare(csv, [Known(Callao)]);

        diffs.Should().HaveCount(2).And.OnlyContain(d => d.Error == null && !d.RequiresDecision && d.Port!.Status == status);
        diffs[0].Should().Match<PlannedDiff>(d => d.Kind == DiffKind.Changed && d.Code == "PECLL" && d.Before!.Count == 1 && (string?)d.Before["uneceStatus"] == "AI");
        diffs[0].After!.Should().Equal(new Dictionary<string, object?> { ["uneceStatus"] = status });
        diffs[1].Should().Match<PlannedDiff>(d => d.Kind == DiffKind.Added && d.Code == "PEPAI" && (string?)d.After!["uneceStatus"] == status);
        Compare(csv, [Known(Callao with { Status = status })]).Should().ContainSingle(because: "lo que no cambia no es una diferencia").Which.Code.Should().Be("PEPAI");
    }

    [Fact]
    public void Un_lugar_sin_estado_que_unece_va_a_retirar_se_carga_como_por_retirar() =>
        Read("X,PE,AAA,Uno,Uno,,,1,,,,\n").Lines[0].Port!.Status.Should().Be("XX");

    [Fact]
    public void Un_pais_que_MDM_no_tiene_da_un_solo_aviso_y_el_alcance_deja_fuera_a_los_demas()
    {
        const string Csv = ",XZ,AAA,Uno,Uno,,AI,1,,,,\n,XZ,BBB,Dos,Dos,,AI,1,,,,\n,PE,PAI,Paita,Paita,,AI,1,,,,\n,CL,VAP,Valparaiso,Valparaiso,,AI,1,,,,\n";

        Compare(Csv, []).Single(d => d.Kind == DiffKind.Error).Error.Should().Contain("XZ").And.Contain("2 lugares");
        Compare(Csv, [], "CL").Should().ContainSingle().Which.Code.Should().Be("CLVAP");
    }

    private const string Repeated = ",PE,CLL,Callao,Callao,CAL,AI,1--4----,0401,,,\n,PE,PAI,Paita,Paita,PIU,RR,1,,,,\n,PE,ILO,Ilo,Ilo,MOQ,ZZ,1,,,,\n,CL,VAP,Valparaiso,Valparaiso,VS,AI,1,,,,\n,CL,ANF,Antofagasta,Antofagasta,AN,AI,1,,,,\n";

    private static EarlierImport Load(int day, string? country = null) =>
        new(Guid.NewGuid(), IsSameFile: true, IsFinished: true) { IsApproved = true, UploadedAt = new DateTimeOffset(2026, 7, day, 0, 0, 0, TimeSpan.Zero), CountryCode = country };

    private static IReadOnlySet<int> LeftOut(params (EarlierImport Import, UnloadedLine[] Lines)[] loads) => RepeatedFile.LinesLeftOut(
        Read(Repeated), new EarlierUploads([.. loads.Select(l => l.Import)], loads.ToDictionary(l => l.Import.Id, IReadOnlyList<UnloadedLine> (l) => l.Lines)));

    [Fact]
    public void De_un_archivo_ya_cargado_queda_por_cargar_lo_ilegible_y_el_pais_entero_que_faltaba()
    {
        UnloadedLine[] first = [new(2, IsWholeCountry: false), new(3, IsWholeCountry: false), new(4, IsWholeCountry: true)];

        LeftOut((Load(1), first)).Should().BeEquivalentTo([2, 3, 4, 5], "el aviso del país solo lleva su primera línea");
        LeftOut((Load(1), first), (Load(2), [new(3, IsWholeCountry: false)])).Should().BeEquivalentTo([3], "la segunda carga recuperó lo demás");
        LeftOut((Load(1), first), (Load(2, "CL"), [])).Should().BeEquivalentTo([2, 3], "la segunda solo miró Chile");
        LeftOut((Load(1), [new(5, IsWholeCountry: false)]), (Load(2), [new(5, IsWholeCountry: true)]))
            .Should().BeEquivalentTo([5], "si el país falta después, lo que la primera ya cargó no vuelve");
    }

    [Fact]
    public void De_un_archivo_cargado_solo_para_un_pais_quedan_por_cargar_los_demas()
    {
        LeftOut((Load(1, "CL"), [])).Should().BeEquivalentTo([1, 2, 3], "nadie miró Perú");
        LeftOut((Load(1, "CL"), []), (Load(2), [new(3, IsWholeCountry: false)])).Should().BeEquivalentTo([3], "la segunda ya miró Perú");

        var later = new EarlierImport(Guid.NewGuid(), IsSameFile: false, IsFinished: true) { IsApproved = true, DataCutoffDate = new DateOnly(2026, 12, 1), CountryCode = "PE" };
        LeftOut((Load(1, "CL"), []), (later, [])).Should().BeEmpty("Perú ya tiene una edición posterior");
    }

    [Fact]
    public void Lo_que_queda_por_cargar_se_compara_solo_y_sin_proponer_bajas()
    {
        KnownPort[] known = [Known(Callao with { Functions = "1" }), Known(Callao with { Code = "PECHM" }), Known(Callao with { Code = "CLIQQ" })];
        List<PlannedDiff> CompareOnly(IReadOnlySet<int>? lines) =>
            [.. UnLocodeComparison.Compare(Read(Repeated), new ImportScope(known.ToDictionary(k => k.Port.Code), Countries, null) { OnlyLines = lines })];

        CompareOnly(null).Select(d => d.Kind).Should().Contain([DiffKind.Changed, DiffKind.Removed], "la primera carga mira el archivo entero");

        CompareOnly(new HashSet<int> { 2, 3, 4, 5 }).Select(d => (d.Kind, d.Code)).Should()
            .Equal((DiffKind.Added, "PEPAI"), (DiffKind.Error, "PEILO"), (DiffKind.Added, "CLVAP"), (DiffKind.Added, "CLANF"));
    }

    [Fact]
    public void Lo_que_fallo_al_aplicarse_pide_siempre_decision_y_lo_demas_solo_si_toca_algo_delicado()
    {
        var earlier = new EarlierUploads([], new Dictionary<Guid, IReadOnlyList<UnloadedLine>>
        {
            [Guid.NewGuid()] = [new(1, IsWholeCountry: false) { IsFailure = true }, new(2, IsWholeCountry: false)],
            [Guid.NewGuid()] = [new(3, IsWholeCountry: false)],
        });
        var failed = RepeatedFile.LinesThatFailed(earlier);
        failed.Should().BeEquivalentTo([1]);

        // Solo cambian las funciones del puerto, que por sí solas no piden decisión.
        PlannedDiff CompareWith(IReadOnlySet<int> failedLines) => UnLocodeComparison.Compare(
            Read(Repeated),
            new ImportScope(new Dictionary<string, KnownPort> { ["PECLL"] = Known(Callao with { Functions = "1" }) }, Countries, null)
            {
                OnlyLines = new HashSet<int> { 1 },
                FailedLines = failedLines,
            }).Should().ContainSingle().Subject;
        CompareWith(failed).Should().Match<PlannedDiff>(d => d.Kind == DiffKind.Changed && d.RequiresDecision);
        CompareWith(new HashSet<int>()).RequiresDecision.Should().BeFalse();
    }
}
