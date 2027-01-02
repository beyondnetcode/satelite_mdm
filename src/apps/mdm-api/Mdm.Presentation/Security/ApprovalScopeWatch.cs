using System.Collections.Concurrent;
using System.Security.Claims;
using Microsoft.Extensions.Options;

namespace Mdm.Presentation.Security;

/// <summary>
/// Avisa de un despliegue a medias (D-116, D-140): el responsable de MDM recibe de UMS todas las opciones, así que un portador suyo
/// que mantiene un área y no la aprueba dice que UMS aún no emite la opción de aprobar. La web esconde el botón y nadie
/// recibe un 403, por eso se mira en cualquier petición. No concede ni deniega nada, y avisa una vez por scope.
/// </summary>
internal sealed partial class ApprovalScopeWatch(IOptions<AuthorizationScopeSettings> settings, ILogger<ApprovalScopeWatch> logger)
{
    private const string OwnerRole = "RESPONSABLE_MDM";

    private readonly ConcurrentDictionary<string, bool> _reported = new(StringComparer.Ordinal);

    public void Check(ClaimsPrincipal user)
    {
        if (!user.HasClaim(CurrentUserClaims.Role, OwnerRole))
        {
            return;
        }

        var granted = CurrentUserClaims.ScopesOf(user);
        var scopes = settings.Value;
        Report(granted, scopes.Update, scopes.PartyApprove);
        Report(granted, scopes.GeographyMaintain, scopes.GeographyApprove);
        Report(granted, scopes.ServicesMaintain, scopes.ServicesApprove);
    }

    private void Report(IReadOnlySet<string> granted, string maintain, string approve)
    {
        if (granted.Contains(maintain) && !granted.Contains(approve) && _reported.TryAdd(approve, true))
        {
            LogMissing(logger, approve);
        }
    }

    [LoggerMessage(EventId = 4031, EventName = "authz.approval_scope_missing", Level = LogLevel.Warning,
        Message = "UMS no concede {Scope} a un responsable de MDM, así que nadie puede aprobar en esa área (en Organizaciones: suspender, activar, archivar, vencer, terminar y cerrar). Carga en UMS la spec de MDM con la opción de aprobar (README, «Orden de despliegue»).")]
    private static partial void LogMissing(ILogger logger, string scope);
}
