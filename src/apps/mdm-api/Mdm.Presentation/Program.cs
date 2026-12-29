using Doukast.Tenancy.Projection;
using Mdm.Application;
using Mdm.Infrastructure;
using Mdm.Presentation.Endpoints.Geography;
using Mdm.Presentation.Endpoints.Health;
using Mdm.Presentation.Endpoints.Locations;
using Mdm.Presentation.Endpoints.Organization;
using Mdm.Presentation.Endpoints.Parties;
using Mdm.Presentation.Endpoints.Reference;
using Mdm.Presentation.Endpoints.SuiteTenants;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

var builder = WebApplication.CreateBuilder(args);

// Errores como application/problem+json (RFC 9457) en toda la API, incluidas las excepciones no
// controladas y los 401/403/404 que genera el framework: todos llevan `type` y `code`.
builder.Services.AddProblemDetails(options =>
    options.CustomizeProblemDetails = context => ProblemDetailsDefaults.Apply(context.HttpContext, context.ProblemDetails));
builder.Services.AddExceptionHandler<BadRequestExceptionHandler>();
builder.Services.ConfigureHttpJsonOptions(options =>
    options.SerializerOptions.Converters.Add(new Iso8601MillisecondsConverter()));

builder.Services.AddApplication();
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddMdmAuthentication(builder.Environment);
builder.AddMdmHttpHardening();

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseMdmTransportHardening();
app.UseAuthentication();
// D-033: el tenant del portador debe operar en la suite (activo o en prueba, con MDM contratado) según la proyección de SSM.
app.UseTenantProjectionGuard();
// Después de autenticar: el cupo es por sujeto y tenant del portador (MDM-SEC-07).
app.UseRateLimiter();
app.UseAuthorization();

app.MapHealthEndpoints();
app.MapOrganizationEndpoints();
app.MapReferenceEndpoints();
app.MapPlaceEndpoints();
app.MapTradeLocationEndpoints();
app.MapGeoImportEndpoints();
app.MapSuccessionEndpoints();
app.MapPostalZoneEndpoints();
app.MapPartyEndpoints();
app.MapLocationEndpoints();
app.MapSuiteTenantEndpoints();

await app.RunAsync();

namespace Mdm.Presentation
{
    /// <summary>Punto de entrada, expuesto para WebApplicationFactory en las pruebas de integración.</summary>
    public partial class Program;
}
