namespace Mdm.Application;

using FluentValidation;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Mdm.Application.BusinessUnits;
using Mdm.Application.Common;
using Mdm.Application.Common.Behaviors;
using Mdm.Application.Geography;
using Mdm.Application.Geography.Imports.Commands;
using Mdm.Application.Geography.Names;
using Mdm.Application.Geography.PostalZones;
using Mdm.Application.Geography.Places;
using Mdm.Application.Geography.Successions;
using Mdm.Application.ExternalSystems;
using Mdm.Application.Locations;
using Mdm.Application.Parties;
using Mdm.Application.ExternalReferences;
using Mdm.Application.PartyRelationships;
using Mdm.Application.Reference;
using Mdm.Application.Services;

/// <summary>Registro de la capa Application en el contenedor nativo (ADR-0041).</summary>
public static class DependencyInjection
{
    /// <summary>
    /// MediatR (handlers del ensamblado), validadores de FluentValidation y el pipeline: el día del tenant
    /// (<see cref="TenantDayBehavior{TRequest, TResponse}"/>) y después <see cref="ValidationBehavior{TRequest, TResponse}"/>. Los puertos
    /// (los repositorios y almacenes de lectura, <c>IUnitOfWork</c>, <c>IAuditTrail</c>, <c>ICurrentUser</c>, <c>ITenantContext</c>) los
    /// registran Infrastructure y Presentation.
    /// </summary>
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        ArgumentNullException.ThrowIfNull(services);

        services.AddMediatR(cfg =>
        {
            cfg.RegisterServicesFromAssembly(ApplicationAssembly.Reference);
            cfg.AddOpenBehavior(typeof(TenantDayBehavior<,>));
            cfg.AddOpenBehavior(typeof(ValidationBehavior<,>));
        });
        services.AddValidatorsFromAssembly(ApplicationAssembly.Reference, includeInternalTypes: true);
        services.AddScoped<BusinessClock>();
        services.AddScoped<RequestAudit>();
        services.AddScoped<PartyWriter>();
        services.AddScoped<BusinessUnitWriter>();
        services.AddScoped<PartyRelationshipWriter>();
        services.AddScoped<RelationshipKindWriter>();
        services.AddScoped<ExternalReferenceWriter>();
        services.AddScoped<LocationWriter>();
        services.AddScoped<ExternalSystemWriter>();
        services.AddScoped<CurrencyWriter>();
        services.AddScoped<UnitOfMeasureWriter>();
        services.AddScoped<ServiceCategoryWriter>();
        services.AddScoped<TaxCatalogWriter>();
        services.AddScoped<ServiceWriter>();
        services.AddScoped<GeoImportReviewer>();
        services.AddScoped<GeographyWriter>();
        services.AddScoped<PlaceNameWriter>();
        services.AddScoped<GeoPlaceWriter>();
        services.AddScoped<SuccessionReviewer>();
        services.AddScoped<PostalZoneWriter>();
        return services;
    }
}
