namespace Mdm.Domain.Parties;

/// <content>Sedes: P-18 a P-22 del contrato.</content>
public sealed partial class Party
{
    public Establishment? FindEstablishment(Guid id) => _establishments.Find(e => e.Id == id);

    /// <summary>Abre una sede. El código no se repite en la Party, tampoco el de una cerrada (<c>INV-PTY-08</c>).</summary>
    public Result<Guid> OpenEstablishment(Code code, EstablishmentData data, PartyOperation operation)
    {
        ArgumentNullException.ThrowIfNull(code);
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(operation);
        var opened = new Establishment(Guid.NewGuid(), code.GetValue(), data with { Purposes = data.Purposes ?? [] }, IsActive: true);
        var error = CheckEstablishmentValue(data, null, operation.Catalogs)
            ?? CheckActive()
            ?? (_establishments.Exists(e => e.Code == opened.Code) ? PartyErrors.EstablishmentCodeNotUnique : null)
            ?? CheckActiveSlots(opened);
        return Write(operation, error, () =>
        {
            _establishments.Add(opened);
            return opened.Id;
        });
    }

    /// <summary>Edita una sede no cerrada. Sin propósitos en la petición, conserva los que tenía.</summary>
    public Result ChangeEstablishment(Guid id, EstablishmentData data, PartyOperation operation)
    {
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(operation);
        var current = FindEstablishment(id);
        if (current is null)
        {
            return Result.Failure(PartyErrors.NotFound);
        }

        var changed = current with { Data = data with { Purposes = data.Purposes ?? current.Purposes } };
        var error = CheckEstablishmentValue(data, current, operation.Catalogs)
            ?? CheckWritable()
            ?? CheckNotClosed(current)
            ?? (current.IsActive ? CheckActiveSlots(changed) : null);
        return Write(operation, error, () => Replace(_establishments, current, changed));
    }

    public Result DeactivateEstablishment(Guid id, PartyOperation operation)
    {
        var current = FindEstablishment(id);
        if (current is null)
        {
            return Result.Failure(PartyErrors.NotFound);
        }

        return Write(
            operation,
            CheckWritable() ?? CheckNotClosed(current) ?? (current.IsActive ? null : PartyErrors.EstablishmentAlreadyInactive),
            () => Replace(_establishments, current, current with { IsActive = false }));
    }

    public Result ReactivateEstablishment(Guid id, PartyOperation operation)
    {
        var current = FindEstablishment(id);
        if (current is null)
        {
            return Result.Failure(PartyErrors.NotFound);
        }

        var error = CheckActive()
            ?? CheckNotClosed(current)
            ?? (current.IsActive ? PartyErrors.EstablishmentAlreadyActive : null)
            ?? CheckActiveSlots(current);
        return Write(operation, error, () => Replace(_establishments, current, current with { IsActive = true }));
    }

    /// <summary>Cierre definitivo; el código sigue ocupado.</summary>
    public Result CloseEstablishment(Guid id, PartyOperation operation)
    {
        ArgumentNullException.ThrowIfNull(operation);
        var current = FindEstablishment(id);
        return current is null
            ? Result.Failure(PartyErrors.NotFound)
            : Write(
                operation,
                CheckWritable() ?? CheckNotClosed(current),
                () => Replace(_establishments, current, current with
                {
                    IsActive = false,
                    Closure = new EstablishmentClosure(operation.Now, operation.Actor.GetValue()),
                }));
    }

    private static string? CheckNotClosed(Establishment establishment) => establishment.IsClosed ? PartyErrors.EstablishmentClosed : null;

    /// <summary>Un tipo sin soporte, o un país que dejó de estar activo, solo se admiten si la sede ya los tenía.</summary>
    private static string? CheckEstablishmentValue(EstablishmentData data, Establishment? current, PartyCatalogs catalogs)
    {
        if (!catalogs.Kinds.TryGetValue(data.KindCode, out var kind))
        {
            return PartyErrors.EstablishmentKindUnknown;
        }

        if (!kind.IsSupported && current?.Data.KindCode != data.KindCode)
        {
            return PartyErrors.EstablishmentKindNotSupported;
        }

        return catalogs.Countries.Contains(data.Address.CountryCode) || current?.Data.Address.CountryCode == data.Address.CountryCode
            ? null
            : PartyErrors.AddressCountryUnknown;
    }

    /// <summary>
    /// Entre las sedes activas, una sola principal (<c>INV-PTY-09</c>) y una sola por omisión para cada propósito
    /// (<c>INV-PTY-36</c>).
    /// </summary>
    private string? CheckActiveSlots(Establishment candidate)
    {
        var others = _establishments.FindAll(e => e.Id != candidate.Id && e.IsActive && !e.IsClosed);
        if (candidate.Data.IsPrincipal && others.Exists(e => e.Data.IsPrincipal))
        {
            return PartyErrors.PrincipalExists;
        }

        var wanted = candidate.Purposes.Where(p => p.IsDefault).Select(p => p.Purpose).ToHashSet();
        return others.Exists(e => e.Purposes.Any(p => p.IsDefault && wanted.Contains(p.Purpose))) ? PartyErrors.PurposeDefaultExists : null;
    }
}
