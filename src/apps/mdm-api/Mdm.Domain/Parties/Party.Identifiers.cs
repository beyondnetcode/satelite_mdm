namespace Mdm.Domain.Parties;

/// <content>Identificadores: P-09 y P-10 del contrato.</content>
public sealed partial class Party
{
    public PartyIdentifier? FindIdentifier(Guid id) => _identifiers.Find(i => i.Id == id);

    /// <summary>El primario vigente ese día.</summary>
    public PartyIdentifier? PrimaryOn(DateOnly day) => _identifiers.Find(i => i.IsPrimary && i.Validity.Includes(day));

    /// <summary>
    /// Añade un identificador. Un primario nuevo exige <c>ReplacesPrimary</c>: el anterior vence el día previo (<c>INV-PTY-03</c>).
    /// </summary>
    public Result<Guid> AddIdentifier(NewIdentifier data, PartyOperation operation)
    {
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(operation);
        // El último de la serie: puede estar vigente hoy o empezar después, y en los dos casos ocupa el sitio.
        var previous = data.IsPrimary ? _identifiers.Where(i => i.IsPrimary).MaxBy(i => i.Validity.From) : null;
        var error = CheckIdentifierValue(data.Key, operation.Catalogs)
            ?? CheckWritable()
            ?? (operation.Facts.IdentifierTaken ? PartyErrors.IdentifierDuplicate : null)
            ?? (previous is null ? null : CheckReplacement(previous, data, operation));
        return Write(operation, error, () =>
        {
            if (previous is not null)
            {
                Replace(_identifiers, previous, previous with { Validity = previous.Validity with { To = data.ValidFrom.AddDays(-1) } });
            }

            var added = new PartyIdentifier(Guid.NewGuid(), data.Key, data.IsPrimary, new Validity(data.ValidFrom, null));
            _identifiers.Add(added);
            return added.Id;
        });
    }

    /// <summary>Vence un identificador que no es el primario vigente.</summary>
    public Result ExpireIdentifier(Guid id, DateOnly validTo, PartyOperation operation)
    {
        ArgumentNullException.ThrowIfNull(operation);
        var identifier = FindIdentifier(id);
        if (identifier is null)
        {
            return Result.Failure(PartyErrors.NotFound);
        }

        var error = CheckWritable()
            ?? (identifier.Validity.To < operation.Today ? PartyErrors.IdentifierAlreadyExpired : null)
            ?? (identifier.IsPrimary ? PartyErrors.PrimaryRequired : null)
            ?? CheckFiscalKept(identifier, null, operation);
        return Write(operation, error, () =>
            Replace(_identifiers, identifier, identifier with { Validity = identifier.Validity with { To = validTo } }));
    }

    private string? CheckIdentifierValue(IdentifierKey key, PartyCatalogs catalogs)
    {
        if (!catalogs.Schemes.TryGetValue(key.SchemeCode, out var scheme) || !scheme.IsActive || scheme.CountryCode != key.CountryCode)
        {
            return PartyErrors.SchemeUnknown;
        }

        return scheme.AllowedTypes.Contains(Type) ? scheme.Check(key.Value) : PartyErrors.SchemeNotAllowed;
    }

    private string? CheckReplacement(PartyIdentifier previous, NewIdentifier data, PartyOperation operation)
    {
        if (!data.ReplacesPrimary)
        {
            return PartyErrors.PrimaryExists;
        }

        return data.ValidFrom <= previous.Validity.From
            ? PartyErrors.Validation.ValidFromNotAfterPrimary
            : CheckFiscalKept(previous, data.Key, operation);
    }

    /// <summary><c>INV-PTY-06</c>: una empresa del grupo no se queda sin identificador fiscal; un sucesor fiscal da continuidad.</summary>
    private string? CheckFiscalKept(PartyIdentifier leaving, IdentifierKey? incoming, PartyOperation operation)
    {
        var isCompany = _roles.Exists(r => r.RoleTypeCode == RoleType.InternalCompany && r.IsCurrent(operation.Today));
        if (!isCompany || !IsFiscal(leaving.Key, operation) || (incoming is not null && IsFiscal(incoming, operation)))
        {
            return null;
        }

        return HasFiscal(operation, leaving.Id) ? null : PartyErrors.FiscalRequired;
    }

    private bool HasFiscal(PartyOperation operation, Guid? except = null) =>
        _identifiers.Exists(i => i.Id != except && IsFiscal(i.Key, operation) && i.Validity.Includes(operation.Today));

    /// <summary>Cuenta también un esquema desactivado: los identificadores existentes se conservan.</summary>
    private static bool IsFiscal(IdentifierKey key, PartyOperation operation) =>
        operation.Catalogs.Schemes.TryGetValue(key.SchemeCode, out var scheme) && scheme.IsFiscal;
}
