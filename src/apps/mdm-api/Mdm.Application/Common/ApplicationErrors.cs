namespace Mdm.Application.Common;

/// <summary>
/// Códigos de error propios de la capa de aplicación (los de dominio viven en
/// <c>DomainErrors</c>). Son contrato igual que aquellos: se añaden, no se renombran.
/// </summary>
public static class ApplicationErrors
{
    /// <summary>El token de concurrencia (If-Match) no coincide con la versión actual.</summary>
    public const string VersionMismatch = "concurrency.version_mismatch";

    /// <summary>La operación exige un usuario autenticado.</summary>
    public const string UserRequired = "auth.user_required";

    /// <summary>
    /// Dato de un fallo de forma (400) que dice de qué campo es, cuando el código solo no lo dice: la misma regla vale para varios. No se
    /// publica con ese nombre: es la clave de <c>errors</c>.
    /// </summary>
    public const string FieldDetail = "field";

    /// <summary>Volver a publicar el estado (D-096).</summary>
    public static class Events
    {
        /// <summary>Sin Kafka configurado, nada saldría.</summary>
        public const string NotConfigured = "events.not_configured";
        public const string RepublishInProgress = "events.republish_in_progress";
        public const string DatasetInvalid = "validation.dataset_invalid";
        public const string TenantIdNotAllowed = "validation.tenant_id_not_allowed";
    }

    public static class Server
    {
        /// <summary>La escritura esperó su turno tras otras sobre los mismos datos y no llegó a tiempo; no quedó nada hecho (D-130).</summary>
        public const string Busy = "server.busy";
    }

    public static class Tenants
    {
        /// <summary>SSM pidió borrar los datos del tenant y aún no se ha terminado (D-127).</summary>
        public const string DataErasureInProgress = "tenant.data_erasure_in_progress";
    }

    /// <summary>Errores de forma de los datos de entrada de una consulta o comando.</summary>
    public static class Validation
    {
        public const string PageInvalid = "validation.page_invalid";
        public const string PageSizeInvalid = "validation.page_size_invalid";
        public const string SortByInvalid = "validation.sort_by_invalid";
        public const string SortOrderInvalid = "validation.sort_order_invalid";
        public const string StatusInvalid = "validation.status_invalid";
        public const string SearchTooLong = "validation.search_too_long";
        public const string IncludeInactiveInvalid = "validation.include_inactive_invalid";
        public const string ExpectedVersionInvalid = "validation.expected_version_invalid";
    }
}
