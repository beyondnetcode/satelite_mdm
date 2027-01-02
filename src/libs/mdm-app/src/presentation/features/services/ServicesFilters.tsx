import { SERVICE_STATUSES, USAGE_KINDS } from '@mdm/contracts';
import { Button, ChoiceChip, ToggleChip, type ChoiceOption } from '@suite/ui';
import { hasServiceFilters, type ServiceSearch } from '../../../domain/service-search.ts';
import { optionFlag, optionText, type FilterOptionField, type FilterOptionValues } from '../../common/FilterOptionsDialog.tsx';
import { SERVICES_TEXTS as T, SERVICE_STATUS_LABEL, USAGE_LABEL } from './texts.ts';

/* Filtros de P-SRV-01 «Servicios»: la línea de chips y los campos de «Opciones de búsqueda» (G-1867). */

// Funciones y no constantes: los nombres se leen al pintar, en el idioma actual.
const usageOptions = (): readonly ChoiceOption[] => USAGE_KINDS.map((kind) => ({ id: kind, name: USAGE_LABEL[kind] }));
const statusOptions = (): readonly ChoiceOption[] => SERVICE_STATUSES.map((status) => ({ id: status, name: SERVICE_STATUS_LABEL[status] }));
/** «Servicio integral»: Todos / Sí / No (`isIntegratedLogisticsService=true|false`). */
const integratedOptions = (): readonly ChoiceOption[] => [
  { id: 'si', name: T.integratedYes },
  { id: 'no', name: T.integratedNo },
];

function integratedChoice(value: boolean | null): string | null {
  if (value === null) return null;
  return value ? 'si' : 'no';
}

function integratedOf(choice: string | null): boolean | null {
  if (choice === 'si') return true;
  return choice === 'no' ? false : null;
}

export interface OptionLists {
  readonly categories: readonly ChoiceOption[];
  readonly measures: readonly ChoiceOption[];
  readonly companies: readonly ChoiceOption[];
  readonly units: readonly ChoiceOption[];
  readonly sites: readonly ChoiceOption[];
}

export interface OptionScope {
  readonly partyApplied: boolean;
  readonly canApprove: boolean;
  /** ¿Puede ver con qué empresas y unidades se usa cada servicio? Pide ver también las organizaciones. */
  readonly slices: boolean;
  readonly withSites: boolean;
}

/** Campos de «Opciones de búsqueda»: unidad y sede solo con la empresa aplicada; la bandeja, solo para quien aprueba. */
export function optionFields(lists: OptionLists, { partyApplied, canApprove, slices, withSites }: OptionScope): readonly FilterOptionField[] {
  const fields: FilterOptionField[] = [
    { kind: 'select', id: 'usage', label: T.usageChip, options: usageOptions(), emptyText: T.anyUsage },
    { kind: 'select', id: 'status', label: T.statusChip, options: statusOptions(), emptyText: T.anyStatus },
    { kind: 'select', id: 'category', label: T.categoryChip, options: lists.categories, emptyText: T.anyCategory },
    { kind: 'select', id: 'measure', label: T.measureChip, options: lists.measures, emptyText: T.anyMeasure },
    { kind: 'select', id: 'integrated', label: T.integratedChip, options: integratedOptions(), emptyText: T.anyIntegrated },
  ];
  if (slices) fields.push({ kind: 'select', id: 'company', label: T.companyChip, options: lists.companies, emptyText: T.anyCompany });
  if (slices && partyApplied) {
    fields.push({ kind: 'select', id: 'unit', label: T.unitChip, options: lists.units, emptyText: T.anyUnit, help: T.placeFieldHelp });
    if (withSites) fields.push({ kind: 'select', id: 'site', label: T.siteChip, options: lists.sites, emptyText: T.anySite, help: T.placeFieldHelp });
  }
  if (canApprove) fields.push({ kind: 'check', id: 'pending', label: T.pendingChip });
  if (slices) fields.push({ kind: 'check', id: 'sheet', label: T.sheetField, description: T.sheetFieldHelp });
  return fields;
}

export function optionValuesOf(search: ServiceSearch): FilterOptionValues {
  return {
    text: search.text,
    usage: search.usageKind ?? '',
    status: search.status ?? '',
    category: search.categoryCode ?? '',
    measure: search.unitOfMeasureCode ?? '',
    integrated: integratedChoice(search.integrated) ?? '',
    company: search.partyId ?? '',
    unit: search.businessUnitCode ?? '',
    site: search.establishmentId ?? '',
    pending: search.pendingOnly,
    sheet: search.sheet,
  };
}

/** Borrador → cambio de la búsqueda; la unidad y la sede son de la empresa aplicada y se sueltan si cambia. */
export function searchChangeOf(values: FilterOptionValues, current: ServiceSearch, canApprove: boolean): Partial<ServiceSearch> {
  const orNull = (id: string): string | null => {
    const value = optionText(values, id);
    return value === '' ? null : value;
  };
  const partyId = orNull('company');
  const samePlace = partyId !== null && partyId === current.partyId;
  return {
    text: optionText(values, 'text'),
    usageKind: USAGE_KINDS.find((kind) => kind === optionText(values, 'usage')) ?? null,
    status: SERVICE_STATUSES.find((status) => status === optionText(values, 'status')) ?? null,
    categoryCode: orNull('category'),
    unitOfMeasureCode: orNull('measure'),
    integrated: integratedOf(orNull('integrated')),
    partyId,
    businessUnitCode: samePlace ? orNull('unit') : null,
    establishmentId: samePlace ? orNull('site') : null,
    pendingOnly: canApprove && optionFlag(values, 'pending'),
    sheet: optionFlag(values, 'sheet'),
  };
}

export interface FilterLineProps {
  readonly search: ServiceSearch;
  readonly update: (change: Partial<ServiceSearch>) => void;
  readonly clear: () => void;
  readonly categoryOptions: readonly ChoiceOption[];
  readonly measureOptions: readonly ChoiceOption[];
  readonly companyOptions: readonly ChoiceOption[];
  readonly unitOptions: readonly ChoiceOption[];
  readonly siteOptions: readonly ChoiceOption[];
  readonly canApprove: boolean;
  readonly slices: boolean;
  readonly withSites: boolean;
}

/** Empresa interna, unidad y sede: a quién se ofrece el servicio. */
function PlaceChips({ search, update, companyOptions, unitOptions, siteOptions, withSites }: Pick<FilterLineProps, 'search' | 'update' | 'companyOptions' | 'unitOptions' | 'siteOptions' | 'withSites'>) {
  return (
    <>
      <ChoiceChip
        label={T.companyChip}
        options={companyOptions}
        value={search.partyId}
        anyText={T.anyCompany}
        onChange={(partyId) => update({ partyId, businessUnitCode: null, establishmentId: null })}
      />
      <ChoiceChip
        label={T.unitChip}
        options={unitOptions}
        value={search.businessUnitCode}
        anyText={T.anyUnit}
        onChange={(businessUnitCode) => update({ businessUnitCode })}
      />
      {withSites && (
        <ChoiceChip label={T.siteChip} options={siteOptions} value={search.establishmentId} anyText={T.anySite} onChange={(establishmentId) => update({ establishmentId })} />
      )}
    </>
  );
}

/**
 * Línea de chips: Sábana, Uso, Estado, Categoría, Unidad de medida (opcional), Servicio integral,
 * empresa interna, unidad y sede, «Pendientes de aprobación» (solo quien aprueba) y «Limpiar»; el recuento va en la barra de
 * resultados (UI-SUITE-001 §4.2). Sin `slices`, no hay sábana ni empresa, unidad y sede; sin `withSites`, no hay sede.
 * La sábana muestra todos los servicios; los demás chips la acotan. La empresa interna es el único eje de organización.
 */
export function FilterLine({ search, update, clear, categoryOptions, measureOptions, companyOptions, unitOptions, siteOptions, canApprove, slices, withSites }: FilterLineProps) {
  return (
    <>
      {slices && <ToggleChip label={T.sheet} selected={search.sheet} onChange={(sheet) => update({ sheet })} />}
      <ChoiceChip
        label={T.usageChip}
        options={usageOptions()}
        value={search.usageKind}
        anyText={T.anyUsage}
        onChange={(value) => update({ usageKind: USAGE_KINDS.find((kind) => kind === value) ?? null })}
      />
      <ChoiceChip
        label={T.statusChip}
        options={statusOptions()}
        value={search.status}
        anyText={T.anyStatus}
        onChange={(value) => update({ status: SERVICE_STATUSES.find((status) => status === value) ?? null })}
      />
      <ChoiceChip label={T.categoryChip} options={categoryOptions} value={search.categoryCode} anyText={T.anyCategory} onChange={(value) => update({ categoryCode: value })} />
      <ChoiceChip
        label={T.measureChip}
        options={measureOptions}
        value={search.unitOfMeasureCode}
        anyText={T.anyMeasure}
        onChange={(unitOfMeasureCode) => update({ unitOfMeasureCode })}
      />
      <ChoiceChip
        label={T.integratedChip}
        options={integratedOptions()}
        value={integratedChoice(search.integrated)}
        anyText={T.anyIntegrated}
        onChange={(value) => update({ integrated: integratedOf(value) })}
      />
      {canApprove && <ToggleChip label={T.pendingChip} selected={search.pendingOnly} onChange={(pendingOnly) => update({ pendingOnly })} />}
      {slices && <PlaceChips search={search} update={update} companyOptions={companyOptions} unitOptions={unitOptions} siteOptions={siteOptions} withSites={withSites} />}
      {hasServiceFilters(search) && (
        <Button onClick={clear} className="h-8">
          {T.clear}
        </Button>
      )}
    </>
  );
}

export function currentUnitOptions(units: ReadonlyArray<{ status: string; displayStatus: string; businessUnitCode: string; businessUnitName: string }> | undefined): readonly ChoiceOption[] {
  return (units ?? [])
    .filter((unit) => unit.status === 'Active' && (unit.displayStatus === 'Current' || unit.displayStatus === 'Scheduled'))
    .filter((unit, index, all) => all.findIndex((item) => item.businessUnitCode === unit.businessUnitCode) === index)
    .map((unit) => ({ id: unit.businessUnitCode, name: `${unit.businessUnitName} (${unit.businessUnitCode})` }));
}

export function openSiteOptions(sites: ReadonlyArray<{ isActive: boolean; isClosed: boolean; id: string; name: string; code: string }> | undefined): readonly ChoiceOption[] {
  return (sites ?? []).filter((site) => site.isActive && !site.isClosed).map((site) => ({ id: site.id, name: `${site.name} (${site.code})` }));
}
