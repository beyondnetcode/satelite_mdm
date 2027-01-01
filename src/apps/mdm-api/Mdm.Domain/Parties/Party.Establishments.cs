namespace Mdm.Domain.Parties;

using Mdm.Domain.Locations;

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
        var error = code.FirstErrorCode()
            ?? EstablishmentDetails.Create(data).FirstErrorCode()
            ?? CheckEstablishmentValue(data, null, operation)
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
        var error = EstablishmentDetails.Create(data).FirstErrorCode()
            ?? CheckEstablishmentValue(data, current, operation)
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

    /// <summary>Cierre definitivo; el código sigue ocupado. Cierra con ella sus lugares de llenado (<c>INV-PTY-22</c>).</summary>
    public Result CloseEstablishment(Guid id, PartyOperation operation)
    {
        ArgumentNullException.ThrowIfNull(operation);
        var current = FindEstablishment(id);
        return current is null
            ? Result.Failure(PartyErrors.NotFound)
            : Write(
                operation,
                CheckWritable() ?? CheckNotClosed(current),
                () =>
                {
                    Replace(_establishments, current, current with { IsActive = false, Closure = new EstablishmentClosure(operation.Now, operation.Actor.GetValue()) });
                    CloseFillingSitesOf(id, operation);
                });
    }

    private static string? CheckNotClosed(Establishment establishment) => establishment.IsClosed ? PartyErrors.EstablishmentClosed : null;

    /// <summary>Un tipo sin soporte solo se admite si la sede ya lo tenía.</summary>
    private static string? CheckEstablishmentValue(EstablishmentData data, Establishment? current, PartyOperation operation)
    {
        if (!operation.Catalogs.Kinds.TryGetValue(data.KindCode, out var kind))
        {
            return PartyErrors.EstablishmentKindUnknown;
        }

        if (!kind.IsSupported && current?.Data.KindCode != data.KindCode)
        {
            return PartyErrors.EstablishmentKindNotSupported;
        }

        return data.LocationId is null ? CheckOwnAddress(data, current, operation) : CheckLocation(data.LocationId, current, operation.Facts.Location);
    }

    /// <summary>Una sede que ya tiene ubicación no vuelve a copiar su dirección: quien aún no conoce la ubicación la perdería sin saberlo.</summary>
    private static string? CheckOwnAddress(EstablishmentData data, Establishment? current, PartyOperation operation)
    {
        if (current?.Data.LocationId is not null)
        {
            return PartyErrors.EstablishmentLocationRequired;
        }

        return AddressRules.Check(data.Address!, current?.Data.Address, new AddressContext(operation.Catalogs.Countries, operation.Facts.Address));
    }

    /// <summary>Una ubicación inactiva no admite usos nuevos, pero la sede que ya la usa la conserva.</summary>
    private static string? CheckLocation(Guid? id, Establishment? current, SiteLocation? location)
    {
        if (current?.Data.LocationId == id)
        {
            return null;
        }

        if (location is null)
        {
            return PartyErrors.EstablishmentLocationNotFound;
        }

        if (!location.IsUsable)
        {
            return PartyErrors.EstablishmentLocationNotUsable;
        }

        return location.HasAddress ? null : PartyErrors.EstablishmentLocationWithoutAddress;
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
