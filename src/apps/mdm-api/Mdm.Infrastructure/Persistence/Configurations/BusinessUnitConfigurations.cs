using Mdm.Domain.BusinessUnits;
using Mdm.Domain.Parties;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Mdm.Infrastructure.Persistence.Configurations;

/// <summary>Catálogo de unidades de negocio (D-114), de la plataforma.</summary>
internal sealed class BusinessUnitConfiguration : IEntityTypeConfiguration<BusinessUnitRecord>
{
    public void Configure(EntityTypeBuilder<BusinessUnitRecord> builder)
    {
        PartyCatalogConfiguration.ConfigureCatalog(builder, "BusinessUnits");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Description).HasMaxLength(UnitDescription.MaxLength);
    }
}

/// <summary>Las asignaciones y los sistemas que usan. Las claves foráneas llevan el tenant: ni la Party ni el sistema pueden ser de otro.</summary>
internal sealed class PartyBusinessUnitConfiguration :
    IEntityTypeConfiguration<PartyBusinessUnitRecord>,
    IEntityTypeConfiguration<PartyBusinessUnitSystemRecord>
{
    /// <summary>Una anulada antes de empezar termina el día anterior a su «desde»: no ocupa ningún día.</summary>
    private const string Validity =
        "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom] OR ([StatusId] = 2 AND [ValidTo] = DATEADD(day, -1, [ValidFrom]))";

    public void Configure(EntityTypeBuilder<PartyBusinessUnitRecord> builder)
    {
        PartyConfiguration.ConfigurePart(builder, "PartyBusinessUnits", Validity);
        builder.ToTable(table =>
        {
            table.HasCheckConstraint("CK_PartyBusinessUnits_StatusId", $"[StatusId] IN ({ReferenceColumns.IdsOf<AssignmentStatus>()})");
            table.HasCheckConstraint(
                "CK_PartyBusinessUnits_Closure",
                "([StatusId] = 1 AND [EndedAt] IS NULL AND [EndedBy] IS NULL)"
                + " OR ([StatusId] = 2 AND [EndedAt] IS NOT NULL AND [EndedBy] IS NOT NULL AND [ValidTo] IS NOT NULL)");
        });
        builder.HasAlternateKey(x => new { x.TenantId, x.Id }).HasName("AK_PartyBusinessUnits_TenantId_Id");
        PartyConfiguration.IsCatalogCode(builder.Property(x => x.BusinessUnitCode));
        builder.Property(x => x.Observations).HasMaxLength(AssignmentTerms.MaxObservations);
        builder.Property(x => x.EndedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.EndedBy).HasMaxLength(AuditColumns.ActorLength);
        builder.Property(x => x.CreatedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.CreatedBy).HasMaxLength(AuditColumns.ActorLength).IsRequired();
        builder.Property(x => x.UpdatedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.UpdatedBy).HasMaxLength(AuditColumns.ActorLength);
        // INV-PTY-28: dos de la misma unidad nunca empiezan el mismo día, ni aunque una se anulara; los demás solapes los comprueba la Party,
        // que sube su versión.
        builder.HasIndex(x => new { x.PartyId, x.BusinessUnitCode, x.ValidFrom }).IsUnique().HasDatabaseName("UX_PartyBusinessUnits_PartyId_Unit_ValidFrom");
        builder.HasIndex(x => new { x.TenantId, x.BusinessUnitCode }).HasDatabaseName("IX_PartyBusinessUnits_TenantId_BusinessUnitCode");
        builder.HasOne<BusinessUnitRecord>().WithMany()
            .HasForeignKey(x => x.BusinessUnitCode).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_PartyBusinessUnits_BusinessUnitCode");
        builder.HasIndex(x => x.BusinessUnitCode).HasDatabaseName("IX_PartyBusinessUnits_BusinessUnitCode");
        builder.HasOne<PartyRoleRecord>().WithMany()
            .HasForeignKey(x => x.PartyRoleId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_PartyBusinessUnits_PartyRoleId");
        builder.HasIndex(x => x.PartyRoleId).HasDatabaseName("IX_PartyBusinessUnits_PartyRoleId");
        builder.HasMany(x => x.Systems).WithOne()
            .HasForeignKey(x => new { x.TenantId, x.AssignmentId })
            .HasPrincipalKey(x => new { x.TenantId, x.Id })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_PartyBusinessUnitSystems_AssignmentId");
    }

    public void Configure(EntityTypeBuilder<PartyBusinessUnitSystemRecord> builder)
    {
        builder.ToTable("PartyBusinessUnitSystems", MdmDbContext.Schema, table =>
            table.HasCheckConstraint("CK_PartyBusinessUnitSystems_Dates", "[RemovedOn] IS NULL OR [RemovedOn] >= [AddedOn]"));
        builder.HasKey(x => x.Id).HasName("PK_PartyBusinessUnitSystems");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.InstanceCode)
            .HasMaxLength(PartyConfiguration.CatalogCodeLength).IsUnicode(false).UseCollation(ReferenceColumns.BinaryCollation);
        // INV-PTY-31: el mismo sistema no está dos veces en uso en una asignación.
        builder.HasIndex(x => new { x.AssignmentId, x.ExternalSystemId })
            .IsUnique().HasFilter("[RemovedOn] IS NULL").HasDatabaseName("UX_PartyBusinessUnitSystems_InUse");
        builder.HasIndex(x => new { x.TenantId, x.AssignmentId }).HasDatabaseName("IX_PartyBusinessUnitSystems_TenantId_AssignmentId");
        builder.HasOne<ExternalSystemRecord>().WithMany()
            .HasForeignKey(x => new { x.TenantId, x.ExternalSystemId })
            .HasPrincipalKey(s => new { s.TenantId, s.Id })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_PartyBusinessUnitSystems_ExternalSystemId");
        builder.HasOne<ExternalSystemInstanceRecord>().WithMany()
            .HasForeignKey(x => new { x.TenantId, x.ExternalSystemId, x.InstanceCode })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_PartyBusinessUnitSystems_InstanceCode");
        builder.HasIndex(x => new { x.TenantId, x.ExternalSystemId, x.InstanceCode }).HasDatabaseName("IX_PartyBusinessUnitSystems_System");
    }
}
