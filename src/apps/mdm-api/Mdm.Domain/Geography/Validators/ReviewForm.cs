namespace Mdm.Domain.Geography;

/// <summary>Forma de una decisión: quién la toma y, si lo dice, por qué.</summary>
internal static class ReviewForm
{
    public static string? Check(string decidedBy, string? reason) =>
        ActorId.Create(decidedBy).FirstErrorCode() ?? (reason?.Length > ReviewReason.MaxLength ? DomainErrors.Validation.ReasonTooLong : null);

    /// <summary>Rechazar exige decir por qué.</summary>
    public static string? CheckGiven(string? reason) => string.IsNullOrWhiteSpace(reason) ? DomainErrors.Validation.ReasonRequired : null;
}
