namespace Mdm.Application.Common;

/// <summary>
/// Puerto de la sede seleccionada en la petición: un acotamiento OPCIONAL que se suma al tenant del
/// portador (<see cref="ITenantContext"/>), nunca lo sustituye ni lo amplía. Sin sede se ve todo lo del
/// tenant; con sede, solo lo de esa sede en los datos que la tienen. La presentación lo implementa desde la
/// cabecera <c>X-Branch-Id</c> y comprueba, una vez por petición, que la sede pertenece al tenant del portador.
/// </summary>
public interface IBranchContext
{
    /// <summary>Sede seleccionada, o <c>null</c> si la petición no acota por sede.</summary>
    Guid? SelectedBranchId { get; }
}
