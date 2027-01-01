namespace Mdm.Domain.PartyRelationships;

/// <summary>Puerto de persistencia de las relaciones entre socios. Solo ve las del tenant de la petición (ADR-0010).</summary>
public interface IPartyRelationshipRepository
{
    Task<PartyRelationship?> GetAsync(Guid id, CancellationToken cancellationToken = default);

    /// <summary>
    /// Deja pasar de una en una las altas del tenant hasta que se libera: que no haya ciclo ni solape depende de las demás relaciones, y dos
    /// altas a la vez no se verían. Mientras tanto, la regla de roles de ese tipo no cambia. Se guarda antes de liberarlo.
    /// </summary>
    Task<IAsyncDisposable> LockStartsAsync(string kindCode, CancellationToken cancellationToken = default);

    Task<RelationshipFacts> GetFactsAsync(RelationshipTerms terms, CancellationToken cancellationToken = default);

    Task AddAsync(PartyRelationship relationship, CancellationToken cancellationToken = default);

    /// <summary>Guarda con concurrencia optimista sobre <see cref="PartyRelationship.PersistedVersion"/>.</summary>
    Task UpdateAsync(PartyRelationship relationship, CancellationToken cancellationToken = default);
}

/// <summary>Puerto de escritura de los tipos de relación. No confirma: lo hace la unidad de trabajo de la petición.</summary>
public interface IRelationshipKindRepository
{
    /// <summary>Por su código exacto, activo o no; nulo si no existe.</summary>
    Task<RelationshipKind?> GetAsync(string code, CancellationToken cancellationToken = default);

    /// <summary>
    /// Impide cambiar la regla de ese tipo e iniciar relaciones suyas, en cualquier tenant, hasta que se libera. Se toma antes de leer el tipo y
    /// se guarda antes de liberarlo.
    /// </summary>
    Task<IAsyncDisposable> LockRulesAsync(string code, CancellationToken cancellationToken = default);

    /// <summary>Lo que hay que saber para cambiar su regla por esa, ese día. Cuenta las relaciones de todos los tenants: la regla es de todos.</summary>
    Task<RoleRuleFacts> GetFactsAsync(RelationshipKind kind, (RoleRules Rules, DateOnly Day) change, CancellationToken cancellationToken = default);

    /// <summary>Guarda con concurrencia optimista sobre <see cref="RelationshipKind.PersistedVersion"/>.</summary>
    Task UpdateAsync(RelationshipKind kind, CancellationToken cancellationToken = default);
}
