using System.Reflection;
using System.Runtime.CompilerServices;
using BeyondNetCode.Shell.Ddd;
using FluentAssertions;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Geography.PostalZones;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;
using Mdm.Domain.ExternalReferences;
using Mdm.Domain.PartyRelationships;
using Mdm.Domain.Services;

namespace Mdm.Domain.Test.Arquitectura;

/// <summary>
/// D-088 a D-090: en los contextos ya migrados, toda raíz hereda de la shell, la que nace en el dominio tiene su validador y todos viven en
/// <c>Validators/</c>. <c>PlaceNames</c> no nace en el dominio: solo comprueba lo que le llega. <c>CountrySettings</c> y <c>GeoImport</c> no cruzan datos: les
/// bastan los validadores de sus objetos de valor.
/// </summary>
public sealed class ValidadoresTest
{
    private static readonly string[] Migrated = ["ExternalSystems", "Locations", "Parties", "Geography", "Regional", "Units", "ServiceCategories", "Services", "BusinessUnits",
        "PartyRelationships", "ExternalReferences", "TaxCatalogs"];

    [Theory]
    [InlineData(typeof(Location))]
    [InlineData(typeof(ExternalSystem))]
    [InlineData(typeof(Party))]
    [InlineData(typeof(TenantCompany))]
    [InlineData(typeof(PostalZone))]
    [InlineData(typeof(Succession))]
    [InlineData(typeof(Service))]
    [InlineData(typeof(PartyRelationship))]
    [InlineData(typeof(ExternalReference))]
    public void Toda_entidad_migrada_tiene_su_validador(Type entity) =>
        entity.GetMethod(nameof(Location.AddValidators), BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly).Should().NotBeNull();

    [Fact]
    public void Todo_objeto_de_valor_migrado_tiene_su_validador()
    {
        var types = typeof(Party).Assembly.GetTypes()
            .Where(t => Migrated.Contains(t.Namespace?.Split('.').ElementAtOrDefault(2)) && IsValueObject(t))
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

    /// <summary>Toda clase del dominio que guarda con qué versión se leyó es una raíz.</summary>
    [Fact]
    public void Toda_raiz_hereda_de_la_shell()
    {
        var roots = typeof(Party).Assembly.GetTypes().Where(t => t.GetProperty(nameof(Party.PersistedVersion)) is not null).ToList();

        roots.Should().Contain([typeof(TenantCompany), typeof(PostalZone), typeof(PlaceNames), typeof(Succession), typeof(GeoImport)]);
        roots.Where(t => t.BaseType is not { IsGenericType: true } b || b.GetGenericTypeDefinition() != typeof(AggregateRoot<,>)).Should().BeEmpty();
    }

    /// <summary>También los de texto, que heredan de <see cref="ValueObject{T}"/> a través de la shell.</summary>
    private static bool IsValueObject(Type type)
    {
        for (var current = type.BaseType; current is not null; current = current.BaseType)
        {
            if (current.IsGenericType && current.GetGenericTypeDefinition() == typeof(ValueObject<>))
            {
                return !type.IsAbstract;
            }
        }

        return false;
    }

    private static string ThisFile([CallerFilePath] string path = "") => path;
}
