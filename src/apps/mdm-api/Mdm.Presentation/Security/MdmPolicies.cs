namespace Mdm.Presentation.Security;

/// <summary>
/// Políticas de autorización por operación (MDM-SEC-02). Cada una exige un tenant válido en el portador
/// y el scope de UMS que <c>Authorization:Scopes</c> asigna a la operación. Los nombres de los scopes
/// están sin decidir por ADR (G-668): por eso viven en configuración y no en el código.
/// </summary>
public static class MdmPolicies
{
    /// <summary>Política por defecto: autenticado y con tenant. Sin scope: solo para lo que no lee datos.</summary>
    public const string Tenant = "mdm.tenant";

    /// <summary>Listar y leer organizaciones y sedes.</summary>
    public const string Read = "mdm.organizacion.leer";

    /// <summary>Dar de alta una organización.</summary>
    public const string Create = "mdm.organizacion.crear";

    /// <summary>Modificar una organización, dar de alta y modificar sedes.</summary>
    public const string Update = "mdm.organizacion.modificar";

    /// <summary>Suspender, activar y archivar organizaciones; desactivar, reactivar y cerrar sedes.</summary>
    public const string Lifecycle = "mdm.organizacion.ciclo-vida";
}
