namespace Mdm.Application.Reference;

using Mdm.Application.Common;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.ServiceCategories;

/// <summary>La categoría creada o cambiada y su nueva versión.</summary>
public sealed record ServiceCategoryWritten(string Code, long Version);

/// <summary>Qué categoría se escribe, con qué versión la vio el cliente y qué asiento deja.</summary>
internal sealed record ServiceCategoryWrite(string Code, long ExpectedVersion, string AuditAction);

/// <summary>
/// Secuencia común de las escrituras de una categoría: existe (404), la versión coincide (412) y las reglas lo permiten (422 y 409). Una que
/// falla no guarda nada ni deja asiento. Es un dato de la plataforma: lo autoriza la presentación, solo al tenant interno (D-069).
///
/// <para>Un cambio no coincide con la escritura de un servicio, que lee el catálogo para saber si puede usar un código: o va antes o va después.</para>
/// </summary>
internal sealed class ServiceCategoryWriter(IServiceCategoryRepository categories, IUnitOfWork unitOfWork, RequestAudit audit)
{
    public async Task<Result<ServiceCategoryWritten>> WriteAsync(ServiceCategoryWrite write, Func<ServiceCategory, ActorId, Result> change, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var turn = await categories.LockAsync(ct).ConfigureAwait(false);
        await using (turn.ConfigureAwait(false))
        {
            var category = await categories.GetAsync(write.Code, ct).ConfigureAwait(false);
            if (category is null)
            {
                return Fail(ServiceCategoryErrors.NotFound);
            }

            if (category.Version != write.ExpectedVersion)
            {
                return Fail(ApplicationErrors.VersionMismatch);
            }

            var outcome = change(category, actor.Value);
            if (outcome.IsFailure)
            {
                return Fail(outcome.Error);
            }

            await categories.UpdateAsync(category, ct).ConfigureAwait(false);
            return await SaveAsync(category, new AuditEntry(write.AuditAction, category.CategoryId, null, actor.Value.GetValue(), null), ct).ConfigureAwait(false);
        }
    }

    /// <summary>Alta: no hay versión que comprobar. El código de una desactivada tampoco está libre.</summary>
    public async Task<Result<ServiceCategoryWritten>> RegisterAsync(NewServiceCategory requested, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var registered = ServiceCategory.Register(requested, actor.Value);
        if (registered.IsFailure)
        {
            return Fail(registered.Error);
        }

        var category = registered.Value;
        if (await categories.GetAsync(category.Code.GetValue(), ct).ConfigureAwait(false) is not null)
        {
            return Fail(ServiceCategoryErrors.CodeNotUnique);
        }

        await categories.AddAsync(category, ct).ConfigureAwait(false);
        return await SaveAsync(category, new AuditEntry(AuditActions.ServiceCategoryRegistered, category.CategoryId, null, actor.Value.GetValue(), null), ct).ConfigureAwait(false);
    }

    private async Task<Result<ServiceCategoryWritten>> SaveAsync(ServiceCategory category, AuditEntry entry, CancellationToken ct)
    {
        audit.Record(entry);
        var saved = await unitOfWork.TrySaveAsync(ct).ConfigureAwait(false);
        return saved.IsFailure ? Fail(saved.Error) : Result<ServiceCategoryWritten>.Success(new ServiceCategoryWritten(category.Code.GetValue(), category.Version));
    }

    private static Result<ServiceCategoryWritten> Fail(string error) => Result<ServiceCategoryWritten>.Failure(error);
}
