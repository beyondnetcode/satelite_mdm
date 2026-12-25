namespace Mdm.Application.Parties;

using Mdm.Application.Abstractions.Messaging;

/// <summary>Escritura sobre una Party existente: qué Party, con qué versión la vio el cliente y por qué.</summary>
public interface IPartyWriteCommand : ICommand<PartyWritten>
{
    Guid PartyId { get; }

    long ExpectedVersion { get; }

    /// <summary>Motivo declarado, para la pista de auditoría.</summary>
    string? Reason => null;
}
