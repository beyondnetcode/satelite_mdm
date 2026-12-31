using System.Security.Cryptography;

namespace Mdm.Domain.Geography.Imports;

/// <summary>El archivo tal cual se subió y su huella, que sale siempre de su contenido.</summary>
public sealed record ImportFile
{
    public const int MaxName = 260;

    private ImportFile(string name, byte[] content)
    {
        Name = name;
        Content = content;
        Sha256 = SHA256.HashData(content);
    }

    public string Name { get; }

    public byte[] Content { get; }

    public byte[] Sha256 { get; }

    public static ImportFile Create(string name, byte[] content) => new(name, content);
}

/// <summary>Lo que trae una subida: de qué fuente y edición es, hasta cuándo valen sus datos, en qué formato y el archivo.</summary>
public sealed record ImportUpload(string SourceCode, string SourceVersion, DateOnly DataCutoffDate)
{
    public required ImportFormat Format { get; init; }

    /// <summary>Nulo si el lote no se acota a un país.</summary>
    public string? CountryCode { get; init; }

    public required ImportFile File { get; init; }
}
