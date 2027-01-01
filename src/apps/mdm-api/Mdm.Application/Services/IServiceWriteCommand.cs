namespace Mdm.Application.Services;

using Mdm.Application.Abstractions.Messaging;

/// <summary>Escritura sobre un servicio existente: cuál, con qué versión lo vio el cliente y por qué.</summary>
public interface IServiceWriteCommand : ICommand<ServiceWritten>
{
    Guid ServiceId { get; }

    long ExpectedVersion { get; }

    /// <summary>Motivo declarado, para el historial y la pista de auditoría.</summary>
    string? Reason => null;
}
