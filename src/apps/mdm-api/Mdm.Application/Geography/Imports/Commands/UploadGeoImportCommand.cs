namespace Mdm.Application.Geography.Imports.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Application.Geography.Imports.DTOs;
using Mdm.Application.Geography.Imports.Queries;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Kernel;

/// <summary>Lo que la persona dice del archivo que sube.</summary>
public sealed record ImportMetadataInput(string? SourceCode, string? SourceVersion, DateOnly? DataCutoffDate, string? Format, string? CountryCode);

/// <summary>IM-02: guarda el archivo tal cual; las diferencias se calculan en segundo plano.</summary>
public sealed record UploadGeoImportCommand(string FileName, byte[] Content, ImportMetadataInput Metadata) : ICommand<ImportAcceptedDto>;

internal sealed class UploadGeoImportCommandHandler(IGeoImportRepository imports, IUnitOfWork unitOfWork, RequestAudit audit)
    : ICommandHandler<UploadGeoImportCommand, ImportAcceptedDto>
{
    private const int PortChunk = 1000;

    private static readonly Dictionary<string, KnownPort> NoPorts = [];

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<ImportAcceptedDto>> Handle(UploadGeoImportCommand request, CancellationToken cancellationToken)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var import = GeoImport.Upload(ToUpload(request), actor.Value);
        var error = import.IsFailure ? import.Error : await CheckCatalogAsync(import.Value.Submitted!, cancellationToken).ConfigureAwait(false);
        if (error is not null)
        {
            return Fail(error);
        }

        var batch = import.Value;
        await imports.AddAsync(batch, cancellationToken).ConfigureAwait(false);
        audit.Record(new AuditEntry(AuditActions.GeoImportUploaded, batch.ImportId, null, actor.Value.GetValue(), null));
        var saved = await unitOfWork.TrySaveAsync(cancellationToken).ConfigureAwait(false);
        return saved.IsFailure ? Fail(saved.Error) : Result<ImportAcceptedDto>.Success(new ImportAcceptedDto(batch.ImportId, batch.Status.Name, batch.Version));
    }

    /// <summary>Lo que falte llega vacío: lo rechaza el agregado, con el código de ese dato.</summary>
    private static ImportUpload ToUpload(UploadGeoImportCommand request)
    {
        var (source, version, cutoff, format, country) = request.Metadata;
        return new ImportUpload(source ?? string.Empty, version?.Trim() ?? string.Empty, cutoff ?? default)
        {
            Format = GeographyLiterals.Find<ImportFormat>(format)!,
            CountryCode = country,
            File = ImportFile.Create(request.FileName, request.Content),
        };
    }

    private async Task<string?> CheckCatalogAsync(ImportUpload upload, CancellationToken ct)
    {
        var source = upload.SourceCode;
        if (!await imports.SourceExistsAsync(source, ct).ConfigureAwait(false))
        {
            return GeoImportErrors.SourceUnknown;
        }

        // Solo la publicación de UNECE tiene lector. Un archivo ilegible se rechaza aquí, antes de guardarlo.
        var content = source == UnLocode.Source && upload.Format == ImportFormat.UnlocodeCsv ? UnLocodeFile.Read(upload.File.Content) : null;
        if (content is not { Failure: null })
        {
            return GeoImportErrors.FileUnsupported;
        }

        return await IsRepeatedAsync(upload, content, ct).ConfigureAwait(false) ? GeoImportErrors.DuplicateFile : null;
    }

    /// <summary>Con un lote del mismo archivo sin terminar, siempre se repite. Si ya se aplicó, salvo que ahora se pueda cargar algo más de él.</summary>
    private async Task<bool> IsRepeatedAsync(ImportUpload upload, UnLocodeContent content, CancellationToken ct)
    {
        var earlier = await imports.ListEarlierAsync(upload.SourceCode, upload.File.Sha256, ct).ConfigureAwait(false);
        var same = earlier.Where(i => i.IsSameFile).ToList();
        if (same.Count == 0 || same.Exists(i => !i.IsFinished))
        {
            return same.Count > 0;
        }

        var leftOut = RepeatedFile.LinesLeftOut(content, await EarlierUploads.LoadAsync(imports, earlier, ct).ConfigureAwait(false));
        var countries = await imports.ListActiveCountriesAsync(ct).ConfigureAwait(false);
        var scope = new ImportScope(NoPorts, countries, upload.CountryCode) { OnlyLines = leftOut };

        // Por tramos: casi siempre basta el primero, y no hace falta traer todos los puertos de MDM.
        foreach (var chunk in RepeatedFile.Loadable(content, scope).Chunk(PortChunk))
        {
            var ports = await imports.ListPortsAsync([.. chunk.Select(l => l.Port!.Code)], ct).ConfigureAwait(false);
            if (RepeatedFile.BringsSomethingNew(content, scope with { Ports = ports, OnlyLines = chunk.Select(l => l.Number).ToHashSet() }))
            {
                return false;
            }
        }

        return true;
    }

    private static Result<ImportAcceptedDto> Fail(string error) => Result<ImportAcceptedDto>.Failure(error);
}
