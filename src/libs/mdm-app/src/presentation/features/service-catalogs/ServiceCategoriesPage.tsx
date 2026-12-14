import { useServiceCategoryCache, useServiceCategoryScreen } from '../../../application/service-catalog-queries.ts';
import { ServiceCatalogScreen } from './ServiceCatalogScreen.tsx';

/** P-SRV-04 «Categorías de servicio» (UI-MDM-003 §6): SC-01 y SC-06 a SC-10. */
export function ServiceCategoriesPage() {
  const catalog = useServiceCategoryScreen();
  const cache = useServiceCategoryCache();
  return <ServiceCatalogScreen catalog={catalog} cache={cache} />;
}
