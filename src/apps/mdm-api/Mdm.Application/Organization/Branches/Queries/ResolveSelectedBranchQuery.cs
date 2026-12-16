namespace Mdm.Application.Organization.Branches.Queries;

using Mdm.Application.Abstractions.Messaging;

/// <summary>
/// Comprueba la sede seleccionada de la petición (<c>IBranchContext</c>): devuelve su identificador si
/// pertenece al tenant del portador, <c>null</c> si la petición no acota por sede, o
/// <c>auth.branch_forbidden</c> si la sede no existe en ese tenant. La presentación la envía una vez por
/// petición, antes del endpoint.
/// </summary>
public sealed record ResolveSelectedBranchQuery : IQuery<Guid?>;
