using Doukast.Tenancy.Projection;
using Mdm.Presentation.Bootstrapping;
using Mdm.Presentation.Endpoints.Geography;
using Mdm.Presentation.Endpoints.Health;
using Mdm.Presentation.Endpoints.ExternalSystems;
using Mdm.Presentation.Endpoints.Locations;
using Mdm.Presentation.Endpoints.Parties;
using Mdm.Presentation.Endpoints.Reference;
using Mdm.Presentation.Endpoints.Services;
using Mdm.Presentation.Endpoints.StateEvents;
using Mdm.Presentation.Endpoints.SuiteTenants;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

var builder = WebApplication.CreateBuilder(args);

builder.AddMdmApi();

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseMdmTransportHardening();
app.UseAuthentication();
// D-033: el tenant del portador debe operar en la suite (activo o en prueba, con MDM contratado) según la proyección de SSM.
app.UseTenantProjectionGuard();
// D-127: y sus datos no se pueden estar borrando.
app.UseMiddleware<TenantErasureGuard>();
// Después de autenticar: el cupo es por sujeto y tenant del portador (MDM-SEC-07).
app.UseRateLimiter();
app.UseAuthorization();

app.MapHealthEndpoints();
app.MapReferenceEndpoints();
app.MapPlaceEndpoints();
app.MapTradeLocationEndpoints();
app.MapGeoImportEndpoints();
app.MapSuccessionEndpoints();
app.MapPostalZoneEndpoints();
app.MapPartyEndpoints();
app.MapLocationEndpoints();
app.MapExternalSystemEndpoints();
app.MapServiceEndpoints();
app.MapSuiteTenantEndpoints();
app.MapEventRepublicationEndpoints();

await app.RunAsync();

namespace Mdm.Presentation
{
    /// <summary>Punto de entrada, expuesto para WebApplicationFactory en las pruebas de integración.</summary>
    public partial class Program;
}
