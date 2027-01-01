using Mdm.Domain.Geography;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Messaging;

/// <summary>
/// Añade al outbox el estado de cada lugar y cada ubicación que se va a guardar. Vive en el guardado del contexto y no en cada caso de uso:
/// así ninguna escritura deja sin avisar a quien mantiene una copia. Lo que se escribe con SQL directo no pasa por aquí y avisa por su cuenta
/// (<see cref="SqlServerTenantDataEraser"/>).
/// </summary>
internal static class OutboxCapture
{
    public static void Append(MdmDbContext context)
    {
        var now = Now();
        var messages = context.ChangeTracker.Entries()
            .Where(e => e.State is EntityState.Added or EntityState.Modified)
            .Select(e => e.Entity switch
            {
                GeoPlaceRecord place => StateEvents.Of(Complete(place, e.State), now),
                LocationRecord location => StateEvents.Of(Complete(context, location, e.State), now),
                _ => null,
            })
            .OfType<OutboxMessageRecord>()
            .ToList();
        context.OutboxMessages.AddRange(messages);
    }

    /// <summary>Al milisegundo, como lo guarda la columna.</summary>
    public static DateTimeOffset Now()
    {
        var now = DateTimeOffset.UtcNow;
        return now.AddTicks(-(now.Ticks % TimeSpan.TicksPerMillisecond));
    }

    /// <summary>
    /// Todo lugar tiene nombre y código, y uno histórico, sucesores: si faltan, se cargó a medias y su estado saldría incompleto. Una localidad no
    /// tiene código.
    /// </summary>
    private static GeoPlaceRecord Complete(GeoPlaceRecord place, EntityState state) => place.Names.Count > 0
        && (place.Codes.Count > 0 || place.TypeId == PlaceType.Locality.Id)
        && (place.StatusId != PlaceStatus.Historical.Id || place.Successors.Count > 0)
        ? place
        : throw new InvalidOperationException($"El lugar {place.Id} ({state}) se guarda sin cargar sus nombres, sus códigos o sus sucesores: su evento saldría incompleto.");

    private static LocationRecord Complete(MdmDbContext context, LocationRecord location, EntityState state)
    {
        // Una ubicación sí puede no tener identificadores: se comprueba que se cargaron, no que haya.
        if (state == EntityState.Modified && !context.Entry(location).Collection(l => l.Identifiers).IsLoaded)
        {
            throw new InvalidOperationException($"La ubicación {location.Id} se guarda sin cargar sus identificadores: su evento saldría incompleto.");
        }

        return location;
    }
}
