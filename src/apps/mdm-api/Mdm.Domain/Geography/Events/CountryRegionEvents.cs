namespace Mdm.Domain.Geography.Events;

/// <summary>El país declaró o cambió su configuración regional. Hoy no se publica (outbox diferido, G-312).</summary>
public sealed record CountryRegionChangedEvent(Guid CountryId, long Version) : DomainEvent;
