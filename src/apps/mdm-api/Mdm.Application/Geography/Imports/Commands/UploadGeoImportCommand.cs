namespace Mdm.Application.Geography.Imports.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using System.Security.Cryptography;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Application.Geography.Imports.DTOs;
using Mdm.Application.Geography.Imports.Queries;
using Mdm.Application.Organization;
using Mdm.Application.Organization.Abstractions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Domain.Regional;

/// <summary>Lo que la persona dice del archivo que sube.</summary>
public sealed record ImportMetadataInput(string? SourceCode, string? SourceVersion, DateOnly? DataCutoffDate, string? Format, string? CountryCode);

/// <summary>IM-02: guarda el archivo tal cual; las diferencias se calculan en segundo plano.</summary>
public sealed record UploadGeoImportCommand(string FileName, byte[] Content, ImportMetadataInput Metadata) : ICommand<ImportAcceptedDto>;

internal sealed class UploadGeoImportCommandHandler(IGeoImportRepository imports, IUnitOfWork unitOfWork, RequestAudit audit)
    : ICommandHandler<UploadGeoImportCommand, ImportAcceptedDto>
{
    private const int MaxSourceCode = 20;
    private const int MaxSourceVersion = 50;
    private const int MaxFileName = 260;

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<ImportAcceptedDto>> Handle(UploadGeoImportCommand request, CancellationToken cancellationToken)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var hash = SHA256.HashData(request.Content);
        var error = CheckForm(request) ?? await CheckCatalogAsync(request, hash, cancellationToken).ConfigureAwait(false);
        if (error is not null)
        {
            return Fail(error);
        }

        var (source, version, cutoff, format, country) = request.Metadata;
        var import = new NewGeoImport(Guid.NewGuid(), source!, version!.Trim(), cutoff!.Value, GeographyLiterals.Find<ImportFormat>(format)!)
        {
            CountryCode = country,
            File = new ImportFile(request.FileName, request.Content, hash),
            UploadedBy = actor.Value.GetValue(),
        };
        await imports.AddAsync(import, cancellationToken).ConfigureAwait(false);
        audit.Record(new AuditEntry(AuditActions.GeoImportUploaded, import.Id, null, import.UploadedBy, null));
        var saved = await unitOfWork.TrySaveAsync(cancellationToken).ConfigureAwait(false);
        return saved.IsFailure ? Fail(saved.Error) : Result<ImportAcceptedDto>.Success(new ImportAcceptedDto(import.Id, ImportStatus.Received.Name, 1));
    }

    private static string? CheckForm(UploadGeoImportCommand request)
    {
        var (source, version, cutoff, format, country) = request.Metadata;
        (bool Invalid, string Error)[] rules =
        [
            (request.Content.Length == 0 || request.FileName.Length is 0 or > MaxFileName, GeoImportValidation.FileRequired),
            (string.IsNullOrWhiteSpace(source) || source.Length > MaxSourceCode, GeoImportValidation.SourceCodeInvalid),
            (string.IsNullOrWhiteSpace(version) || version.Trim().Length > MaxSourceVersion, GeoImportValidation.SourceVersionInvalid),
            (cutoff is null, GeoImportValidation.CutoffDateInvalid),
            (GeographyLiterals.Find<ImportFormat>(format) is null, GeoImportValidation.FormatInvalid),
            (country is not null && CountryCode.Find(country) is null, PartyErrors.Validation.CountryCodeInvalid),
        ];
        return Array.Find(rules, r => r.Invalid).Error;
    }

    private async Task<string?> CheckCatalogAsync(UploadGeoImportCommand request, byte[] hash, CancellationToken ct)
    {
        var source = request.Metadata.SourceCode!;
        if (!await imports.SourceExistsAsync(source, ct).ConfigureAwait(false))
        {
            return GeoImportErrors.SourceUnknown;
        }

        // Solo la publicación de UNECE tiene lector. Un archivo ilegible se rechaza aquí, antes de guardarlo.
        var isReadable = source == UnLocode.Source && request.Metadata.Format == ImportFormat.UnlocodeCsv.Name && UnLocodeFile.Read(request.Content).Failure is null;
        if (!isReadable)
        {
            return GeoImportErrors.FileUnsupported;
        }

        return await imports.FileExistsAsync(source, hash, ct).ConfigureAwait(false) ? GeoImportErrors.DuplicateFile : null;
    }

    private static Result<ImportAcceptedDto> Fail(string error) => Result<ImportAcceptedDto>.Failure(error);
}
