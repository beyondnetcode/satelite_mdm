using System.Reflection;
using FluentAssertions;
using Mdm.Infrastructure.Messaging;

namespace Mdm.Infrastructure.Test.Messaging;

/// <summary>Un flujo nuevo sin su topic, o fuera de los conocidos, se quedaría pendiente sin publicarse: aquí falla antes.</summary>
public sealed class OutboxStreamsTest
{
    private static readonly string[] Declared =
        [.. typeof(OutboxStreams).GetFields(BindingFlags.Public | BindingFlags.Static).Where(f => f.IsLiteral).Select(f => (string)f.GetRawConstantValue()!)];

    [Fact]
    public void Todo_flujo_declarado_es_conocido_y_tiene_su_propio_topic()
    {
        Declared.Should().NotBeEmpty().And.BeEquivalentTo(OutboxStreams.Known);

        var options = new KafkaOptions();
        Declared.Select(options.TopicOf).Should().OnlyHaveUniqueItems().And.NotContain(string.Empty);
    }
}
