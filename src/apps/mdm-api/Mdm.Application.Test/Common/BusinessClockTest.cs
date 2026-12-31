namespace Mdm.Application.Test.Common;

using Moq;
using Mdm.Application.Common;
using Mdm.Application.Common.Behaviors;
using Mdm.Domain.Kernel;

public sealed class BusinessClockTest
{
    /// <summary>Las 03:30 UTC del 15 de junio: el 14 en Lima y en Santiago (UTC-4), y ya el 15 en Madrid.</summary>
    private static readonly DateTimeOffset Now = new(2026, 6, 15, 3, 30, 0, TimeSpan.Zero);

    private static readonly DateOnly Fourteenth = new(2026, 6, 14);

    private readonly Mock<TimeProvider> _time = new();
    private readonly Mock<ITenantTimeZoneReader> _zones = new();
    private readonly BusinessClock _clock;

    public BusinessClockTest()
    {
        _time.Setup(t => t.GetUtcNow()).Returns(Now);
        _clock = new BusinessClock(_time.Object);
    }

    [Theory]
    [InlineData(null, 14)]
    [InlineData("America/Santiago", 14)]
    [InlineData("Europe/Madrid", 15)]
    [InlineData("America/Atlantida", 14)]
    public void El_dia_es_el_de_la_zona_del_tenant_y_sin_una_conocida_el_de_la_plataforma(string? zone, int day)
    {
        _clock.UseZone(zone);

        _clock.Today.Should().Be(new DateOnly(2026, 6, day));
        _clock.UtcNow.Should().Be(Now);
    }

    [Fact]
    public void El_dia_sigue_el_horario_de_verano_de_la_zona()
    {
        // 03:30 UTC de enero: en Santiago (UTC-3 en verano) ya es el 15; en Lima, aún el 14.
        _time.Setup(t => t.GetUtcNow()).Returns(new DateTimeOffset(2026, 1, 15, 3, 30, 0, TimeSpan.Zero));
        _clock.UseZone("America/Santiago");

        _clock.Today.Should().Be(new DateOnly(2026, 1, 15));
        BusinessClock.PlatformToday(_time.Object).Should().Be(new DateOnly(2026, 1, 14));
    }

    [Fact]
    public async Task El_pipeline_pone_el_reloj_en_la_zona_del_tenant_una_sola_vez_por_peticion()
    {
        _zones.Setup(z => z.GetAsync(It.IsAny<CancellationToken>())).ReturnsAsync("Europe/Madrid");
        var behavior = new TenantDayBehavior<object, Result>(_clock, _zones.Object);
        _clock.Today.Should().Be(Fourteenth);

        for (var i = 0; i < 2; i++)
        {
            await behavior.Handle(new object(), () => Task.FromResult(Result.Success()), TestContext.Current.CancellationToken);
        }

        _clock.Today.Should().Be(new DateOnly(2026, 6, 15));
        _zones.Verify(z => z.GetAsync(It.IsAny<CancellationToken>()), Times.Once);
    }
}
