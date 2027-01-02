using Mdm.Domain.PartyRelationships;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Mdm.Infrastructure.Persistence.Configurations;

/// <summary>Las relaciones entre Parties. Las dos claves foráneas llevan el tenant: ningún extremo puede ser de otro.</summary>
internal sealed class PartyRelationshipConfiguration : IEntityTypeConfiguration<PartyRelationshipRecord>
{
    public void Configure(EntityTypeBuilder<PartyRelationshipRecord> builder)
    {
        builder.ToTable("PartyRelationships", MdmDbContext.Schema, table =>
        {
            table.HasCheckConstraint("CK_PartyRelationships_Ends", "[FromPartyId] <> [ToPartyId]");
            // Anulada antes de empezar: terminada el día anterior a su «desde» (D-141), como en PartyBusinessUnits.
            table.HasCheckConstraint(
                "CK_PartyRelationships_Validity", "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom] OR ([StatusId] = 2 AND [ValidTo] = DATEADD(day, -1, [ValidFrom]))");
            table.HasCheckConstraint("CK_PartyRelationships_StatusId", $"[StatusId] IN ({ReferenceColumns.IdsOf<RelationshipStatus>()})");
            table.HasCheckConstraint("CK_PartyRelationships_Ended", "[StatusId] = 1 OR [ValidTo] IS NOT NULL");
            table.HasCheckConstraint("CK_PartyRelationships_Version", "[Version] >= 1");
        });
        builder.HasKey(x => x.Id).HasName("PK_PartyRelationships");
        builder.Property(x => x.Id).ValueGeneratedNever();
        PartyConfiguration.IsCatalogCode(builder.Property(x => x.KindCode));
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.ConfigureAudit();
        builder.HasOne<PartyRecord>().WithMany()
            .HasForeignKey(x => new { x.TenantId, x.FromPartyId })
            .HasPrincipalKey(p => new { p.TenantId, p.Id })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_PartyRelationships_FromPartyId");
        builder.HasOne<PartyRecord>().WithMany()
            .HasForeignKey(x => new { x.TenantId, x.ToPartyId })
            .HasPrincipalKey(p => new { p.TenantId, p.Id })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_PartyRelationships_ToPartyId");
        builder.HasOne<RelationshipKindRecord>().WithMany()
            .HasForeignKey(x => x.KindCode).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_PartyRelationships_KindCode");
        builder.HasIndex(x => new { x.TenantId, x.FromPartyId, x.KindCode }).HasDatabaseName("IX_PartyRelationships_TenantId_FromPartyId_KindCode");
        builder.HasIndex(x => new { x.TenantId, x.ToPartyId, x.KindCode }).HasDatabaseName("IX_PartyRelationships_TenantId_ToPartyId_KindCode");
        builder.HasIndex(x => x.KindCode).HasDatabaseName("IX_PartyRelationships_KindCode");
    }
}

/// <summary>Los tipos de relación y los roles que piden en cada extremo (D-114), de la plataforma.</summary>
internal sealed class RelationshipKindConfiguration :
    IEntityTypeConfiguration<RelationshipKindRecord>,
    IEntityTypeConfiguration<RelationshipKindRoleTypeRecord>
{
    public void Configure(EntityTypeBuilder<RelationshipKindRecord> builder)
    {
        PartyCatalogConfiguration.ConfigureCatalog(builder, "RelationshipKinds");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.FromLabel).HasMaxLength(100).IsRequired();
        builder.Property(x => x.ToLabel).HasMaxLength(100).IsRequired();
        builder.HasMany(x => x.RoleTypes).WithOne()
            .HasForeignKey(x => x.KindCode).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_RelationshipKindRoleTypes_KindCode");
    }

    public void Configure(EntityTypeBuilder<RelationshipKindRoleTypeRecord> builder)
    {
        builder.ToTable("RelationshipKindRoleTypes", MdmDbContext.Schema, table =>
            table.HasCheckConstraint("CK_RelationshipKindRoleTypes_EndId", $"[EndId] IN ({ReferenceColumns.IdsOf<RelationshipEnd>()})"));
        builder.HasKey(x => new { x.KindCode, x.EndId, x.RoleTypeCode }).HasName("PK_RelationshipKindRoleTypes");
        PartyConfiguration.IsCatalogCode(builder.Property(x => x.KindCode));
        PartyConfiguration.IsCatalogCode(builder.Property(x => x.RoleTypeCode));
        builder.HasOne<PartyRoleTypeRecord>().WithMany()
            .HasForeignKey(x => x.RoleTypeCode).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_RelationshipKindRoleTypes_RoleTypeCode");
        builder.HasIndex(x => x.RoleTypeCode).HasDatabaseName("IX_RelationshipKindRoleTypes_RoleTypeCode");
    }
}
