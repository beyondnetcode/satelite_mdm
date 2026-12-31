using System.Reflection;
using System.Runtime.CompilerServices;
using BeyondNetCode.Shell.Ddd;
using FluentAssertions;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

namespace Mdm.Domain.Test.Arquitectura;

/// <summary>D-088: en los contextos ya migrados, toda entidad tiene su validador de la shell y todos viven en <c>Validators/</c>.</summary>
public sealed class ValidadoresTest
{
    private static readonly string[] Migrated = ["Locations", "Parties"];

    [Theory]
    [InlineData(typeof(Location))]
    [InlineData(typeof(Party))]
    public void Toda_entidad_migrada_tiene_su_validador(Type entity) =>
        entity.GetMethod(nameof(Location.AddValidators), BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly).Should().NotBeNull();

    [Fact]
    public void Todo_objeto_de_valor_migrado_tiene_su_validador()
    {
        var types = typeof(Party).Assembly.GetTypes()
            .Where(t => Migrated.Contains(t.Namespace?.Split('.')[^1]) && t.BaseType is { IsGenericType: true } b && b.GetGenericTypeDefinition() == typeof(ValueObject<>))
            .ToList();

        types.Should().NotBeEmpty();
        types.Where(t => t.GetMethod(nameof(Location.AddValidators), BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly) is null).Should().BeEmpty();
    }

    [Fact]
    public void Todo_validador_migrado_esta_en_su_carpeta()
    {
        var domain = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(ThisFile())!, "..", "..", "Mdm.Domain"));
        var files = Migrated.SelectMany(c => Directory.EnumerateFiles(Path.Combine(domain, c), "*.cs", SearchOption.AllDirectories))
            .Where(f => File.ReadAllText(f).Contains(": AbstractRuleValidator<", StringComparison.Ordinal)).ToList();

        files.Should().NotBeEmpty();
        files.Where(f => Path.GetFileName(Path.GetDirectoryName(f)) != "Validators").Should().BeEmpty();
    }

    private static string ThisFile([CallerFilePath] string path = "") => path;
}
