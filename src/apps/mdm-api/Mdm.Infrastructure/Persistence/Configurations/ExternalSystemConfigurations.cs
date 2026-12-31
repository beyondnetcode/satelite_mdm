using Doukast.Tenancy.Projection;
using Mdm.Domain.ExternalSystems;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Mdm.Infrastructure.Persistence.Configurations;

/// <summary>
/// Esquema físico de los sistemas externos (D-106). <c>LocationIdentifiers.ExternalSystemId</c> no tiene clave foránea hacia aquí: hay
/// códigos guardados antes de que existiera el catálogo.
/// </summary>
internal sealed class ExternalSystemConfiguration :
    IEntityTypeConfiguration<ExternalSystemRecord>,
    IEntityTypeConfiguration<ExternalSystemInstanceRecord>,
    IEntityTypeConfiguration<ExternalSystemObjectTypeRecord>
{
    public void Configure(EntityTypeBuilder<ExternalSystemRecord> builder)
    {
        builder.ToTable("ExternalSystems", MdmDbContext.Schema, table =>
        {
            table.HasCheckConstraint("CK_ExternalSystems_StatusId", $"[StatusId] IN ({ReferenceColumns.IdsOf<ExternalSystemStatus>()})");
            table.HasCheckConstraint("CK_ExternalSystems_OriginId", $"[OriginId] IN ({ReferenceColumns.IdsOf<SystemOrigin>()})");
            table.HasCheckConstraint("CK_ExternalSystems_Version", "[Version] >= 1");
        });
        builder.HasKey(x => x.Id).HasName("PK_ExternalSystems");
        builder.Property(x => x.Id).ValueGeneratedNever();
        // Principal de las claves foráneas compuestas: una instancia o un tipo solo puede ser del mismo tenant.
        builder.HasAlternateKey(x => new { x.TenantId, x.Id }).HasName("AK_ExternalSystems_TenantId_Id");
        PartyConfiguration.IsCatalogCode(builder.Property(x => x.Code));
        builder.Property(x => x.Name).HasMaxLength(200).UseCollation(MdmDbContext.Collation).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.ConfigureAudit();
        builder.HasIndex(x => new { x.TenantId, x.Code }).IsUnique().HasDatabaseName("UX_ExternalSystems_TenantId_Code");
        builder.HasOne<TenantProjection>().WithMany()
            .HasForeignKey(x => x.TenantId)
            .HasPrincipalKey(p => p.SsmTenantParentId)
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_ExternalSystems_tenant_TenantId");
        ConfigureEntries(builder.HasMany(x => x.Instances).WithOne(), "FK_ExternalSystemInstances_ExternalSystemId");
        ConfigureEntries(builder.HasMany(x => x.ObjectTypes).WithOne(), "FK_ExternalSystemObjectTypes_ExternalSystemId");
    }

    public void Configure(EntityTypeBuilder<ExternalSystemInstanceRecord> builder)
    {
        builder.ToTable("ExternalSystemInstances", MdmDbContext.Schema);
        ConfigureEntry(builder, "PK_ExternalSystemInstances");
    }

    public void Configure(EntityTypeBuilder<ExternalSystemObjectTypeRecord> builder)
    {
        builder.ToTable("ExternalSystemObjectTypes", MdmDbContext.Schema, table => table.HasCheckConstraint(
            "CK_ExternalSystemObjectTypes_AppliesTo", $"[AppliesTo] BETWEEN 1 AND {(int)ExternalObjectKinds.All}"));
        ConfigureEntry(builder, "PK_ExternalSystemObjectTypes");
    }

    private static void ConfigureEntry<T>(EntityTypeBuilder<T> builder, string key)
        where T : ExternalSystemEntryRecord
    {
        builder.HasKey(x => new { x.TenantId, x.ExternalSystemId, x.Code }).HasName(key);
        PartyConfiguration.IsCatalogCode(builder.Property(x => x.Code));
        builder.Property(x => x.Name).HasMaxLength(200).UseCollation(MdmDbContext.Collation).IsRequired();
    }

    private static void ConfigureEntries<T>(ReferenceCollectionBuilder<ExternalSystemRecord, T> entries, string foreignKey)
        where T : ExternalSystemEntryRecord =>
        entries.HasForeignKey(x => new { x.TenantId, x.ExternalSystemId })
            .HasPrincipalKey(x => new { x.TenantId, x.Id })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName(foreignKey);
}
