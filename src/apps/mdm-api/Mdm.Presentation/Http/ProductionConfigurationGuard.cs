using System.Data.Common;

namespace Mdm.Presentation.Http;

/// <summary>
/// Impide arrancar fuera de Development con valores de desarrollo (MDM-SEC-07, MDM-SEC-15): <c>AllowedHosts</c>
/// ausente o <c>*</c>, cadena de conexión con la cuenta <c>sa</c>, sin cifrar o sin validar el certificado, y el
/// JWKS marcador <c>ums.invalid</c>. Sin <c>ASPNETCORE_ENVIRONMENT</c> el entorno es Production: también aplica.
/// </summary>
public static class ProductionConfigurationGuard
{
    public static void Enforce(IConfiguration configuration, IHostEnvironment environment)
    {
        ArgumentNullException.ThrowIfNull(configuration);
        ArgumentNullException.ThrowIfNull(environment);
        if (environment.IsDevelopment())
        {
            return;
        }

        var problems = Check(configuration).ToList();
        if (problems.Count > 0)
        {
            throw new InvalidOperationException(
                $"Configuración de desarrollo en el entorno '{environment.EnvironmentName}': {string.Join(" ", problems)}");
        }
    }

    public static IEnumerable<string> Check(IConfiguration configuration)
    {
        var hosts = configuration["AllowedHosts"];
        if (string.IsNullOrWhiteSpace(hosts) || hosts.Split(';').Any(h => h.Trim() == "*"))
        {
            yield return "'AllowedHosts' debe listar los hosts del entorno (no '*').";
        }

        var jwks = configuration["Authentication:Jwks:Url"];
        if (jwks is not null && jwks.Contains("ums.invalid", StringComparison.OrdinalIgnoreCase))
        {
            yield return "'Authentication:Jwks:Url' sigue siendo el marcador ums.invalid.";
        }

        foreach (var problem in CheckConnection(configuration.GetConnectionString("Mdm")))
        {
            yield return problem;
        }
    }

    private static IEnumerable<string> CheckConnection(string? connection)
    {
        if (string.IsNullOrWhiteSpace(connection))
        {
            yield break;
        }

        var builder = new DbConnectionStringBuilder { ConnectionString = connection };
        if (IsTrue(builder, "TrustServerCertificate") || IsTrue(builder, "Trust Server Certificate"))
        {
            yield return "La cadena de conexión no debe confiar en cualquier certificado (TrustServerCertificate).";
        }

        if (IsFalse(builder, "Encrypt"))
        {
            yield return "La cadena de conexión debe cifrar (Encrypt).";
        }

        if (new[] { "User Id", "UID", "User", "Username" }.Any(k => Value(builder, k) is { } user
            && string.Equals(user.Trim(), "sa", StringComparison.OrdinalIgnoreCase)))
        {
            yield return "La aplicación no debe conectarse con la cuenta 'sa'.";
        }
    }

    private static string? Value(DbConnectionStringBuilder builder, string key) =>
        builder.TryGetValue(key, out var value) ? Convert.ToString(value, System.Globalization.CultureInfo.InvariantCulture) : null;

    private static bool IsTrue(DbConnectionStringBuilder builder, string key) =>
        Value(builder, key)?.Trim() is { } v && (v.Equals("true", StringComparison.OrdinalIgnoreCase) || v.Equals("yes", StringComparison.OrdinalIgnoreCase));

    private static bool IsFalse(DbConnectionStringBuilder builder, string key) =>
        Value(builder, key)?.Trim() is { } v && (v.Equals("false", StringComparison.OrdinalIgnoreCase) || v.Equals("no", StringComparison.OrdinalIgnoreCase) || v.Equals("optional", StringComparison.OrdinalIgnoreCase));
}
