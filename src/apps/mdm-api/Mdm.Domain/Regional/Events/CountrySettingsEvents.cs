namespace Mdm.Domain.Regional.Events;

/// <summary>Se declaró o cambió la configuración regional de un país. Hoy no se publica (outbox diferido, G-312).</summary>
public sealed record CountrySettingsChangedEvent(string CountryCode, long Version) : DomainEvent;
