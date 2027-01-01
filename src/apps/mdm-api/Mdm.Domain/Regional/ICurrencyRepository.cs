namespace Mdm.Domain.Regional;

/// <summary>Puerto de escritura del catálogo de monedas. No confirma: lo hace la unidad de trabajo de la petición.</summary>
public interface ICurrencyRepository
{
    /// <summary>Por su código exacto, activa o no; nula si no existe.</summary>
    Task<Currency?> GetAsync(string code, CancellationToken cancellationToken = default);

    /// <summary>¿Tiene ese número otra moneda, activa o no?</summary>
    Task<bool> IsNumericCodeTakenAsync(string numericCode, string exceptCode, CancellationToken cancellationToken = default);

    /// <summary>¿La tiene algún país en su configuración regional?</summary>
    Task<bool> IsInUseAsync(string code, CancellationToken cancellationToken = default);

    Task AddAsync(Currency currency, CancellationToken cancellationToken = default);

    /// <summary>Guarda con concurrencia optimista sobre <see cref="Currency.PersistedVersion"/>.</summary>
    Task UpdateAsync(Currency currency, CancellationToken cancellationToken = default);
}
