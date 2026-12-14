import { useUnitOfMeasureCache, useUnitOfMeasureScreen } from '../../../application/service-catalog-queries.ts';
import { ServiceCatalogScreen } from './ServiceCatalogScreen.tsx';

/** P-SRV-05 «Unidades de medida» (UI-MDM-003 §6): SC-02 y SC-11 a SC-15. */
export function UnitsOfMeasurePage() {
  const catalog = useUnitOfMeasureScreen();
  const cache = useUnitOfMeasureCache();
  return <ServiceCatalogScreen catalog={catalog} cache={cache} />;
}
