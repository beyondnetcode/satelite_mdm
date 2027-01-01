using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.RegularExpressions;
using FluentAssertions;
using Mdm.Domain.Parties;
using Mdm.Domain.Services;
using Mdm.Infrastructure.Messaging;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.Test.Messaging;

/// <summary>El mensaje de <c>mdm.service.state</c> (D-120) y los campos que declara su contrato, <c>ServiceEvent</c> de API-MDM-004.</summary>
public sealed partial class ServiceStateTest
{
    private static readonly DateOnly From = new(2026, 11, 1);
    private static readonly DateTimeOffset Now = new(2026, 12, 31, 10, 0, 0, TimeSpan.Zero);
    private static readonly Guid Tenant = Guid.NewGuid();

    private static ServiceRecord Service() => new()
    {
        Id = Guid.NewGuid(),
        TenantId = Tenant,
        Code = "DIST",
        Name = "Distribución",
        CategoryCode = "TRANSPORT",
        UnitOfMeasureCode = "DAY",
        StatusId = (byte)ServiceStatus.Draft.Id,
        Version = 4,
        CreatedAt = Now.AddDays(-1),
        CreatedBy = "quien-crea",
        Usages =
        [
            new ServiceUsageRecord
            {
                Id = Guid.NewGuid(),
                KindId = (byte)UsageKind.SALE.Id,
                StatusId = (byte)UsageStatus.Open.Id,
                TaxTreatments = [new ServiceTaxTreatmentRecord { Id = Guid.NewGuid(), CountryCode = "PE", TaxAffectationTypeCode = "PE-10", ValidFrom = From }],
                Assignments =
                [
                    Assignment("TRANSPORT", AssignmentStatus.Ended),
                    Assignment("DEPOT", AssignmentStatus.Active),
                ],
            },
        ],
    };

    private static ServiceUsageAssignmentRecord Assignment(string unit, AssignmentStatus status) => new()
    {
        Id = Guid.NewGuid(),
        PartyId = Guid.NewGuid(),
        Party = new PartyRecord { Code = "UNILOG" },
        BusinessUnitCode = unit,
        StatusId = (byte)status.Id,
        ValidFrom = From,
        CreatedBy = "quien-asocia",
        EndedBy = "quien-termina",
    };

    private static JsonElement BodyOf(ServiceRecord row) => JsonDocument.Parse(StateEvents.Of(row, Now).Payload!).RootElement;

    private static IEnumerable<string> NamesOf(JsonElement element) => element.EnumerateObject().Select(p => p.Name);

    [Fact]
    public void Lleva_el_estado_completo_con_nulos_explicitos_y_las_asociaciones_terminadas()
    {
        var row = Service();

        var message = StateEvents.Of(row, Now);
        var body = BodyOf(row);

        (message.Type, message.Key, message.TenantId, message.Stream).Should().Be(("mdm.service.state", row.Id.ToString(), Tenant, OutboxStreams.Service));
        (body.GetProperty("sequence").GetInt64(), body.GetProperty("schemaVersion").GetInt32(), body.GetProperty("status").GetString()).Should().Be((4, 2, "Draft"));
        body.GetProperty("firstActivatedAt").ValueKind.Should().Be(JsonValueKind.Null);
        body.GetProperty("occurredAt").GetDateTimeOffset().Should().Be(row.CreatedAt, "nadie lo cambió después");
        var usage = body.GetProperty("usages")[0];
        usage.GetProperty("mdmReferenceId").GetGuid().Should().Be(row.Usages[0].Id);
        usage.GetProperty("assignments").EnumerateArray().Select(a => (a.GetProperty("businessUnitCode").GetString(), a.GetProperty("status").GetString(), a.GetProperty("partyCode").GetString()))
            .Should().Equal(("DEPOT", "Active", "UNILOG"), ("TRANSPORT", "Ended", "UNILOG"));
        message.Payload.Should().NotContain("quien-", "no dice quién lo cambió").And.NotContain(Tenant.ToString(), "el tenant va en la cabecera");
    }

    [Fact]
    public void Los_campos_son_los_del_contrato()
    {
        var body = BodyOf(Service());
        var usage = body.GetProperty("usages")[0];

        NamesOf(body).Should().BeEquivalentTo(Contract("ServiceEvent"));
        NamesOf(usage).Should().BeEquivalentTo(Contract("ServiceEventUsage"));
        NamesOf(usage.GetProperty("taxTreatments")[0]).Should().BeEquivalentTo(Contract("ServiceEventTaxTreatment"));
        NamesOf(usage.GetProperty("assignments")[0]).Should().BeEquivalentTo(Contract("ServiceEventUsageAssignment"));
    }

    [Fact]
    public void Un_servicio_borrado_no_lleva_cuerpo()
    {
        var id = Guid.NewGuid();

        StateEvents.ServiceRemoved(Tenant, id, Now).Should().Match<OutboxMessageRecord>(m =>
            m.Type == "mdm.service.removed" && m.Key == id.ToString() && m.TenantId == Tenant && m.Payload == null && m.Stream == OutboxStreams.Service);
    }

    /// <summary>Las propiedades de un esquema del OpenAPI, por su sangría: no hace falta un lector de YAML.</summary>
    private static List<string> Contract(string schema)
    {
        var block = File.ReadLines(ContractPath()).SkipWhile(l => l != $"    {schema}:").Skip(1).TakeWhile(l => l.StartsWith("     ", StringComparison.Ordinal));
        return [.. block.SkipWhile(l => l != "      properties:").Skip(1).Select(l => Property().Match(l)).Where(m => m.Success).Select(m => m.Groups[1].Value)];
    }

    private static string ContractPath([CallerFilePath] string file = "") =>
        Path.GetFullPath(Path.Combine(Path.GetDirectoryName(file)!, "../../../../../docs/02-diseno/openapi-servicios-mdm-004.yaml"));

    [GeneratedRegex("^ {8}([A-Za-z]+):")]
    private static partial Regex Property();
}
