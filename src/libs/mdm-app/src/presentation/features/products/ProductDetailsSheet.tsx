import { type Product, type ProductDetail } from '@mdm/contracts';
import { DetailsSheet, LoadError, SkeletonRows, intlLocale } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { vesselProductQueries } from '../../../application/vessel-product-queries.ts';
import { AuditStamp } from '../../common/AuditStamp.tsx';
import { PRODUCT_COLUMNS as C, PRODUCT_FORM_TEXTS as F, PRODUCT_TEXTS as T } from './texts.ts';

/* Hoja de detalles de solo lectura de un producto (G-1867). */

function auditOf(when: string | null, who: string | null): ReactNode {
  return when === null ? F.none : <AuditStamp at={when} by={who} />;
}

function numberText(value: number | null, unit: string): string {
  return value === null ? F.none : `${value.toLocaleString(intlLocale())} ${unit}`;
}

function temperatureText(detail: Product): string {
  const { storageTemperatureMinC: min, storageTemperatureMaxC: max } = detail;
  if (min === null && max === null) return F.none;
  if (min !== null && max !== null) return F.temperatureRange(min.toLocaleString(intlLocale()), max.toLocaleString(intlLocale()));
  return min === null ? F.temperatureUpTo(String(max?.toLocaleString(intlLocale()))) : F.temperatureFrom(min.toLocaleString(intlLocale()));
}

/** Los tipos de producto activos del producto, por nombre. */
export function productTypesText(product: Product): string {
  const active = product.productTypes.filter((type) => type.isActive);
  return active.length === 0 ? T.noTypes : active.map((type) => type.name).join(', ');
}

function detailItems(detail: ProductDetail): ReadonlyArray<{ readonly label: string; readonly value: ReactNode }> {
  return [
    { label: C.code, value: detail.code },
    { label: C.name, value: detail.name },
    { label: C.description, value: detail.technicalDescription ?? F.none },
    { label: C.hsCode, value: detail.hsCode ?? F.none },
    { label: C.types, value: productTypesText(detail) },
    { label: C.unit, value: detail.unitOfMeasure === null ? F.none : `${detail.unitOfMeasure.code} · ${detail.unitOfMeasure.name}` },
    { label: C.temperature, value: temperatureText(detail) },
    { label: C.division, value: detail.dangerousGoodsDivision === null ? F.none : `${detail.dangerousGoodsDivision.code} · ${detail.dangerousGoodsDivision.name}` },
    { label: C.unNumber, value: detail.unNumber ?? F.none },
    { label: C.weight, value: numberText(detail.averageWeightKg, 'kg') },
    { label: C.volume, value: numberText(detail.averageVolumeM3, 'm³') },
    { label: C.status, value: detail.status === 'Active' ? T.active : T.inactive },
    { label: F.createdAt, value: auditOf(detail.createdAt, detail.createdBy) },
    { label: F.updatedAt, value: auditOf(detail.updatedAt, detail.updatedBy) },
  ];
}

/** Ficha del producto (PD-03): los datos y la auditoría, leídos al abrirla. */
export function ProductDetailsSheet({ item, onClose }: { readonly item: Product; readonly onClose: () => void }) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const detail = useQuery(vesselProductQueries.product(gateway, role, item.productId));
  if (detail.isError) {
    return (
      <DetailsSheet title={F.viewTitle(item.code)} items={[]} onClose={onClose}>
        <LoadError subject={F.loadSubject} error={detail.error} onRetry={() => void detail.refetch()} />
      </DetailsSheet>
    );
  }
  if (detail.data === undefined) {
    return (
      <DetailsSheet title={F.viewTitle(item.code)} items={[]} onClose={onClose}>
        <SkeletonRows count={6} rowClassName="h-10 w-full" />
      </DetailsSheet>
    );
  }
  return <DetailsSheet title={F.viewTitle(detail.data.code)} subtitle={detail.data.name} items={detailItems(detail.data)} onClose={onClose} />;
}
