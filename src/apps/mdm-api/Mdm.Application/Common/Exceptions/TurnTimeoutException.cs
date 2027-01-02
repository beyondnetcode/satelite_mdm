namespace Mdm.Application.Common.Exceptions;

/// <summary>
/// Una escritura esperó su turno tras otras que tocan los mismos datos y se agotó el tiempo. Se espera antes de guardar, así que no quedó nada hecho:
/// repetirla es seguro. La API la responde con <c>503</c> y <c>Retry-After</c> (D-130).
/// </summary>
public sealed class TurnTimeoutException : TimeoutException
{
    public TurnTimeoutException()
        : base("No llegó el turno de la escritura a tiempo.")
    {
    }

    public TurnTimeoutException(string message)
        : base(message)
    {
    }

    public TurnTimeoutException(string message, Exception innerException)
        : base(message, innerException)
    {
    }
}
