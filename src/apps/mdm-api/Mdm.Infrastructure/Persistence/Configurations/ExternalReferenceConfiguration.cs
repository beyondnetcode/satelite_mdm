using Mdm.Application.Common.Exceptions;
using Mdm.Domain.ExternalReferences;
using Mdm.Domain.ExternalSystems;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Mdm.Infrastructure.Persistence.Configurations;

/// <summary>
/// Las referencias externas (D-118). Todas las claves foráneas llevan el tenant. La de una sede o un rol lleva también la Party, así que
/// <c>PartyId</c> es siempre la dueña. La instancia y el tipo apuntan al catálogo, que no los quita.
/// </summary>
internal sealed class ExternalReferenceConfiguration : IEntityTypeConfiguration<ExternalReferenceRecord>
{
    private const int Establishment = (int)ExternalObjectKinds.Establishment;
    private const int Party = (int)ExternalObjectKinds.Party;
    private const int PartyRole = (int)ExternalObjectKinds.PartyRole;
    private const int Service = (int)ExternalObjectKinds.Service;

    public void Configure(EntityTypeBuilder<ExternalReferenceRecord> builder)
    {
        builder.ToTable("ExternalReferences", MdmDbContext.Schema, table =>
        {
            table.HasCheckConstraint("CK_ExternalReferences_StatusId", $"[StatusId] IN ({ReferenceColumns.IdsOf<SyncStatus>()})");
            table.HasCheckConstraint("CK_ExternalReferences_Object", $"""
                ([ObjectKind] = {Party} AND [PartyId] IS NOT NULL AND [EstablishmentId] IS NULL AND [PartyRoleId] IS NULL AND [ServiceId] IS NULL)
                OR ([ObjectKind] = {Establishment} AND [PartyId] IS NOT NULL AND [EstablishmentId] IS NOT NULL AND [PartyRoleId] IS NULL AND [ServiceId] IS NULL)
                OR ([ObjectKind] = {PartyRole} AND [PartyId] IS NOT NULL AND [EstablishmentId] IS NULL AND [PartyRoleId] IS NOT NULL AND [ServiceId] IS NULL)
                OR ([ObjectKind] = {Service} AND [PartyId] IS NULL AND [EstablishmentId] IS NULL AND [PartyRoleId] IS NULL AND [ServiceId] IS NOT NULL)
                """);
            table.HasCheckConstraint("CK_ExternalReferences_Version", "[Version] >= 1");
        });
        builder.HasKey(x => x.Id).HasName("PK_ExternalReferences");
        builder.Property(x => x.Id).ValueGeneratedNever();
        PartyConfiguration.IsCatalogCode(builder.Property(x => x.ExternalObjectType));
        builder.Property(x => x.SystemInstance).HasMaxLength(PartyConfiguration.CatalogCodeLength).IsUnicode(false).UseCollation(ReferenceColumns.BinaryCollation);
        builder.Property(x => x.ExternalKey).HasMaxLength(ExternalKey.MaxKeyLength).UseCollation(ReferenceColumns.BinaryCollation).IsRequired();
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.ConfigureAudit();

        // INV-PTY-13 e INV-SRV-11: la clave apunta a un solo objeto, aunque esté desvinculada. Sin filtro: sin instancia también es única.
        builder.HasIndex(x => new { x.TenantId, x.ExternalSystemId, x.ExternalObjectType, x.ExternalKey, x.SystemInstance })
            .IsUnique().HasFilter(null).HasDatabaseName(DuplicateKeyConflictException.ExternalReferenceKey);
        builder.HasIndex(x => new { x.TenantId, x.ExternalSystemId, x.SystemInstance }).HasDatabaseName("IX_ExternalReferences_TenantId_System_Instance");
        builder.HasIndex(x => new { x.TenantId, x.PartyId, x.EstablishmentId }).HasDatabaseName("IX_ExternalReferences_TenantId_PartyId_EstablishmentId");
        builder.HasIndex(x => new { x.TenantId, x.PartyId, x.PartyRoleId }).HasDatabaseName("IX_ExternalReferences_TenantId_PartyId_PartyRoleId");
        builder.HasIndex(x => new { x.TenantId, x.ServiceId }).HasDatabaseName("IX_ExternalReferences_TenantId_ServiceId");
        ConfigureCatalog(builder);
        ConfigureObjects(builder);
    }

    private static void ConfigureCatalog(EntityTypeBuilder<ExternalReferenceRecord> builder)
    {
        builder.HasOne<ExternalSystemRecord>().WithMany()
            .HasForeignKey(x => new { x.TenantId, x.ExternalSystemId })
            .HasPrincipalKey(s => new { s.TenantId, s.Id })
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_ExternalReferences_ExternalSystemId");
        builder.HasOne<ExternalSystemInstanceRecord>().WithMany()
            .HasForeignKey(x => new { x.TenantId, x.ExternalSystemId, x.SystemInstance })
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_ExternalReferences_SystemInstance");
        builder.HasOne<ExternalSystemObjectTypeRecord>().WithMany()
            .HasForeignKey(x => new { x.TenantId, x.ExternalSystemId, x.ExternalObjectType })
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_ExternalReferences_ExternalObjectType");
    }

    private static void ConfigureObjects(EntityTypeBuilder<ExternalReferenceRecord> builder)
    {
        builder.HasOne<PartyRecord>().WithMany()
            .HasForeignKey(x => new { x.TenantId, x.PartyId })
            .HasPrincipalKey(p => new { p.TenantId, p.Id })
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_ExternalReferences_PartyId");
        builder.HasOne<EstablishmentRecord>().WithMany()
            .HasForeignKey(x => new { x.TenantId, x.PartyId, x.EstablishmentId })
            .HasPrincipalKey(e => new { e.TenantId, e.PartyId, e.Id })
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_ExternalReferences_EstablishmentId");
        builder.HasOne<PartyRoleRecord>().WithMany()
            .HasForeignKey(x => new { x.TenantId, x.PartyId, x.PartyRoleId })
            .HasPrincipalKey(r => new { r.TenantId, r.PartyId, r.Id })
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_ExternalReferences_PartyRoleId");
        builder.HasOne<ServiceRecord>().WithMany()
            .HasForeignKey(x => new { x.TenantId, x.ServiceId })
            .HasPrincipalKey(s => new { s.TenantId, s.Id })
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_ExternalReferences_ServiceId");
    }
}
