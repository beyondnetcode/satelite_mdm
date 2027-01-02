using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Mdm.Infrastructure.Persistence.Configurations;

/// <summary>Esquema físico de los borrados pendientes (D-127). Sin filtro por tenant: los lee un proceso de fondo, y la API solo pregunta si hay uno.</summary>
internal sealed class TenantErasureConfiguration : IEntityTypeConfiguration<TenantErasureRecord>
{
    public void Configure(EntityTypeBuilder<TenantErasureRecord> builder)
    {
        builder.ToTable("TenantErasures", MdmDbContext.Schema, table => table.HasCheckConstraint("CK_TenantErasures_Revision", "[Revision] >= 1"));
        builder.HasKey(x => x.TenantId).HasName("PK_TenantErasures");
        builder.Property(x => x.TenantId).ValueGeneratedNever();

        // Con toda su precisión: redondeado al milisegundo podría incluir algo creado después.
        builder.Property(x => x.CreatedUntil).HasColumnType("datetimeoffset(7)");
        builder.Property(x => x.RequestedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.NextAttemptAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.LastProgressAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.LastError).HasMaxLength(500);
    }
}
