namespace Mdm.Application.Test.Geography;

using System.IO.Compression;
using System.Text;
using FluentAssertions;
using Mdm.Application.Geography.Imports;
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
    public void Solo_se_propone_retirar_en_los_paises_que_trae_el_archivo()
    {
        var manual = Known(Callao with { Code = "PEMAN" }, isManual: true);
        var illegible = Known(Callao with { Code = "PEILO" });
        var chile = Known(Callao with { Code = "CLVAP" });

        var diffs = Compare(",PE,PAI,Paita,Paita,,AI,1,,,,\n,PE,ILO,,,,AI,1,,,,\n", [Known(Callao), manual, illegible, chile]);

        diffs.Where(d => d.Kind == DiffKind.Removed).Should().ContainSingle()
            .Which.Should().Match<PlannedDiff>(d => d.Code == "PECLL" && d.RequiresDecision && d.LineNumber == 0);
    }

    [Fact]
    public void Los_estados_que_MDM_no_guarda_dan_un_aviso_por_estado()
    {
        var rejected = string.Concat("ABCDEFGHJKL".Select(c => $",PE,AA{c},Uno,Uno,,RR,1,,,,\n"));
        var csv = rejected + ",PE,CLL,Callao,Callao,,QQ,1,,,,\n,PE,CCC,Tres,Tres,,UR,1,,,,\n,PE,DDD,Cuatro,Cuatro,,,1,,,,\n,XZ,EEE,Cinco,Cinco,,RR,1,,,,\n";

        var diffs = Compare(csv, []);

        diffs.Should().HaveCount(5).And.OnlyContain(d => d.Kind == DiffKind.Error && d.Code == null);
        diffs.Select(d => d.LineNumber).Should().Equal(1, 12, 13, 14, 15);
        diffs[0].Error.Should().Contain("«RR» (solicitud rechazada)").And.Contain("Sin cargar: 11 (PEAAA,").And.Contain("PEAAK…").And.NotContain("PEAAL");
        diffs[1].Error.Should().Contain("«QQ»").And.Contain("1 (PECLL)");
        diffs[2].Error.Should().Contain("«UR»");
        diffs[3].Error.Should().Contain("sin estado UNECE");
        diffs[4].Error.Should().Contain("el país XZ");
    }

    [Theory]
    [InlineData("AI", true, "«AI», y sigue como válido")]
    [InlineData("RQ", true, "«RQ», y sigue sin ser válido")]
    [InlineData("AI", false, "«AI», y sigue sin ser válido")]
    public void Un_puerto_que_MDM_ya_tiene_sale_con_su_codigo_y_el_estado_que_conserva(string status, bool isActive, string kept)
    {
        const string Csv = ",PE,CLL,Callao,Callao,,RR,1,,,,\n,PE,PAI,Paita,Paita,,RR,1,,,,\n,PE,ILO,Ilo,Ilo,,RR,1,,,,\n";

        var diffs = Compare(Csv, [Known(Callao with { Status = status }, isActive), Known(Callao with { Code = "PEILO" })]);

        diffs.Should().HaveCount(3).And.OnlyContain(d => d.Kind == DiffKind.Error && !d.RequiresDecision);
        diffs.Select(d => (d.Code, d.LineNumber)).Should().Equal(("PECLL", 1), ("PEILO", 3), (null, 2));
        diffs[0].Error.Should().Contain("«RR»").And.Contain(kept);
        diffs[2].Error.Should().Contain("1 (PEPAI)");
    }

    [Fact]
    public void Un_lugar_mal_escrito_sigue_siendo_un_error_de_su_linea_aunque_su_estado_no_se_guarde() =>
        Read(",PE,AAA,Uno,Uno,,RR,9,,,,\n,PE,PAI,Paita,Paita,,AI,1,,,,\n").Lines[0].Error.Should().Contain("función");

    [Fact]
    public void Un_pais_que_MDM_no_tiene_da_un_solo_aviso_y_el_alcance_deja_fuera_a_los_demas()
    {
        const string Csv = ",XZ,AAA,Uno,Uno,,AI,1,,,,\n,XZ,BBB,Dos,Dos,,AI,1,,,,\n,PE,PAI,Paita,Paita,,AI,1,,,,\n,CL,VAP,Valparaiso,Valparaiso,,AI,1,,,,\n";

        Compare(Csv, []).Single(d => d.Kind == DiffKind.Error).Error.Should().Contain("XZ").And.Contain("2 lugares");
        Compare(Csv, [], "CL").Should().ContainSingle().Which.Code.Should().Be("CLVAP");
    }
}
