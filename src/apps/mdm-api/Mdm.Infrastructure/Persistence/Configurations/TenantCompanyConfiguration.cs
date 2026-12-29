using Doukast.Tenancy.Projection;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Mdm.Infrastructure.Persistence.Configurations;

/// <summary>Esquema físico de <c>mdm.TenantCompanies</c> (D-080): la clave primaria y el índice único hacen el uno a uno.</summary>
internal sealed class TenantCompanyConfiguration : IEntityTypeConfiguration<TenantCompanyRecord>
{
    public const string PrimaryKey = "PK_TenantCompanies";

    public void Configure(EntityTypeBuilder<TenantCompanyRecord> builder)
    {
        builder.ToTable("TenantCompanies", MdmDbContext.Schema, table => table.HasCheckConstraint("CK_TenantCompanies_Version", "[Version] >= 1"));
        builder.HasKey(x => x.TenantId).HasName(PrimaryKey);
        builder.Property(x => x.TenantId).ValueGeneratedNever();
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.ConfigureAudit();
        builder.HasOne<TenantProjection>().WithOne()
            .HasForeignKey<TenantCompanyRecord>(x => x.TenantId)
            .HasPrincipalKey<TenantProjection>(p => p.SsmTenantParentId)
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_TenantCompanies_tenant_TenantId");
        // Compuesta: la empresa solo puede ser una Party del mismo tenant.
        builder.HasOne<PartyRecord>().WithOne()
            .HasForeignKey<TenantCompanyRecord>(x => new { x.TenantId, x.PartyId })
            .HasPrincipalKey<PartyRecord>(p => new { p.TenantId, p.Id })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_TenantCompanies_PartyId");
        builder.HasIndex(x => new { x.TenantId, x.PartyId }).IsUnique().HasDatabaseName("UX_TenantCompanies_TenantId_PartyId");
        builder.HasIndex(x => x.PartyId).IsUnique().HasDatabaseName("UX_TenantCompanies_PartyId");
    }
}
