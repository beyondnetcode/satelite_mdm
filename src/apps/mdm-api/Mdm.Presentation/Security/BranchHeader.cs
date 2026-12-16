using Microsoft.Extensions.Primitives;

namespace Mdm.Presentation.Security;

/// <summary>
/// Lectura de la cabecera opcional <c>X-Branch-Id</c>: la sede seleccionada que acota la petición dentro del
/// tenant del portador. Solo dice qué sede pide el cliente; que pertenezca a su tenant lo comprueba
/// <see cref="BranchSelectionFilter"/> una vez por petición.
/// </summary>
public static class BranchHeader
{
    /// <summary>Nombre de la cabecera.</summary>
    public const string Name = "X-Branch-Id";

    /// <summary>Lee la cabecera de la petición.</summary>
    public static BranchHeaderValue Read(HttpRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        return Parse(request.Headers[Name]);
    }

    /// <summary>
    /// Ausente, vacía o solo espacios: sin sede. Un GUID no vacío (en cualquier formato que admita
    /// <see cref="Guid.TryParse(string?, out Guid)"/>): esa sede. Inválida: un valor que no es GUID, el GUID vacío,
    /// o varios valores distintos (cabecera repetida o separada por comas); repetir el mismo GUID no es ambiguo.
    /// </summary>
    public static BranchHeaderValue Parse(StringValues values)
    {
        Guid? selected = null;
        foreach (var raw in values)
        {
            if (string.IsNullOrWhiteSpace(raw))
            {
                continue;
            }

            foreach (var part in raw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                if (!Guid.TryParse(part, out var id) || id == Guid.Empty || (selected is { } previous && previous != id))
                {
                    return BranchHeaderValue.Invalid;
                }

                selected = id;
            }
        }

        return selected is { } branchId ? BranchHeaderValue.Of(branchId) : BranchHeaderValue.Absent;
    }
}

/// <summary>Resultado de leer <c>X-Branch-Id</c>: válida (con o sin sede) o inválida.</summary>
public readonly record struct BranchHeaderValue(bool IsValid, Guid? BranchId)
{
    /// <summary>Sin cabecera, o vacía: la petición no acota por sede.</summary>
    public static BranchHeaderValue Absent => new(true, null);

    /// <summary>Cabecera ilegible o ambigua: la petición se rechaza con 400.</summary>
    public static BranchHeaderValue Invalid => new(false, null);

    /// <summary>Una sede concreta.</summary>
    public static BranchHeaderValue Of(Guid branchId) => new(true, branchId);
}
