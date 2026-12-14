import { DateField, SelectField, Switch, TextField, formatCivilDate, type SelectOption } from '@suite/ui';
import type { DescriptiveDraft, DescriptiveField, TreatmentDraft, TreatmentField } from '../../../domain/service-form.ts';
import { FORM_TEXTS as T } from './texts.ts';
import { activeOptions, type ServiceCatalogs } from './use-service-catalogs.ts';

/** Opciones con el valor vigente aunque ya no esté activo: un servicio conserva su código (D-046). */
function withCurrent(options: readonly SelectOption[], current: string, catalog: ReadonlyMap<string, { readonly name: string }>): SelectOption[] {
  if (current === '' || options.some((option) => option.id === current)) return [...options];
  return [...options, { id: current, name: `${catalog.get(current)?.name ?? current} (desactivado)` }];
}

interface DescriptiveProps {
  readonly draft: DescriptiveDraft;
  readonly errors: Readonly<Partial<Record<DescriptiveField, string | undefined>>>;
  readonly idOf: (field: DescriptiveField) => string;
  readonly onChange: (change: Partial<DescriptiveDraft>, field: DescriptiveField) => void;
  readonly catalogs: ServiceCatalogs;
  /** Tras la primera activación, unidad e inicio fijos (`INV-SRV-07`). */
  readonly locked: boolean;
  /** Servicio activado y sin `service.approve`: «servicio integral logístico» se ve deshabilitado y dice por qué. */
  readonly integratedLocked: boolean;
  readonly readOnly: boolean;
}

/**
 * Datos del servicio (UI-MDM-003 §3 «Datos» y §4 grupo 1), comunes al alta y a la edición. Los selectores cargan los
 * catálogos SC-01, SC-02 y SC-05 solo con los activos; tras activar, unidad e inicio no se editan y lo dicen.
 */
export function DescriptiveFields({ draft, errors, idOf, onChange, catalogs, locked, integratedLocked, readOnly }: DescriptiveProps) {
  return (
    <>
      <TextField
        fieldId={idOf('name')}
        label={T.name}
        required
        maxLength={200}
        value={draft.name}
        error={errors.name}
        readOnly={readOnly}
        onChange={(event) => onChange({ name: event.target.value }, 'name')}
      />
      <TextField
        fieldId={idOf('invoiceDescription')}
        label={T.invoiceDescription}
        maxLength={250}
        value={draft.invoiceDescription}
        error={errors.invoiceDescription}
        readOnly={readOnly}
        onChange={(event) => onChange({ invoiceDescription: event.target.value }, 'invoiceDescription')}
      />
      <SelectField
        fieldId={idOf('categoryCode')}
        label={T.category}
        required
        options={withCurrent(activeOptions(catalogs.categories), draft.categoryCode, catalogs.categories)}
        value={draft.categoryCode}
        error={errors.categoryCode}
        disabled={readOnly}
        onChange={(event) => onChange({ categoryCode: event.target.value }, 'categoryCode')}
      />
      <SelectField
        fieldId={idOf('unitOfMeasureCode')}
        label={T.unit}
        required
        options={withCurrent(activeOptions(catalogs.units), draft.unitOfMeasureCode, catalogs.units)}
        value={draft.unitOfMeasureCode}
        error={errors.unitOfMeasureCode}
        help={locked ? 'Fija desde la activación' : undefined}
        disabled={readOnly || locked}
        onChange={(event) => onChange({ unitOfMeasureCode: event.target.value }, 'unitOfMeasureCode')}
      />
      <SelectField
        fieldId={idOf('additionalDataProfileCode')}
        label={T.profile}
        emptyText={T.noProfile}
        options={withCurrent(activeOptions(catalogs.profiles), draft.additionalDataProfileCode, catalogs.profiles)}
        value={draft.additionalDataProfileCode}
        error={errors.additionalDataProfileCode}
        disabled={readOnly}
        onChange={(event) => onChange({ additionalDataProfileCode: event.target.value }, 'additionalDataProfileCode')}
      />
      <Switch
        id={idOf('isIntegratedLogisticsService')}
        label={T.integrated}
        description={integratedLocked ? T.integratedLockedHelp : T.integratedHelp}
        active={draft.isIntegratedLogisticsService}
        disabled={readOnly || integratedLocked}
        onChange={(isIntegratedLogisticsService) => onChange({ isIntegratedLogisticsService }, 'isIntegratedLogisticsService')}
      />
      {locked ? (
        // Fecha civil en el formato del resto de la web (dd/mm/aaaa), como la ficha del servicio: no se edita.
        <TextField fieldId={idOf('validFrom')} label={T.validFrom} value={formatCivilDate(draft.validFrom)} readOnly help="Fija desde la activación" />
      ) : (
        <DateField
          fieldId={idOf('validFrom')}
          label={T.validFrom}
          help={T.validFromHelp}
          value={draft.validFrom}
          error={errors.validFrom}
          onValueChange={(value) => onChange({ validFrom: value }, 'validFrom')}
        />
      )}
      <DateField
        fieldId={idOf('validTo')}
        label={T.validTo}
        help={T.validToHelp}
        value={draft.validTo}
        error={errors.validTo}
        onValueChange={(value) => onChange({ validTo: value }, 'validTo')}
      />
    </>
  );
}

interface TreatmentProps {
  readonly draft: TreatmentDraft;
  readonly errors: Readonly<Partial<Record<TreatmentField, string | undefined>>>;
  readonly idOf: (field: TreatmentField) => string;
  readonly onChange: (change: Partial<TreatmentDraft>, field: TreatmentField) => void;
  readonly catalogs: ServiceCatalogs;
  /** El tratamiento es obligatorio (añadir un tratamiento): sin la opción «sin tratamiento». */
  readonly required: boolean;
  readonly readOnly: boolean;
}

/**
 * Tratamiento tributario por uso y país (UI-MDM-003 §4 grupo 3): país (Perú; el único con catálogo en la primera
 * entrega, `SU-API-SRV-09`), afectación del IGV (SC-03) y detracción opcional con su tasa (SC-04). Sin precio ni cuenta.
 */
export function TreatmentFields({ draft, errors, idOf, onChange, catalogs, required, readOnly }: TreatmentProps) {
  const affectations = [...catalogs.affectations.values()]
    .filter((item) => item.isActive && item.countryCode === draft.countryCode)
    .map((item) => ({ id: item.code, name: `${item.name} (${item.officialCode})` }));
  const detractions = [...catalogs.detractions.values()]
    .filter((item) => item.isActive && item.countryCode === draft.countryCode)
    .map((item) => ({ id: item.code, name: `${item.name} (${item.officialCode})${item.ratePercent === null ? '' : ` · ${item.ratePercent} %`}` }));
  return (
    <>
      <SelectField fieldId={idOf('countryCode')} label={T.country} options={[{ id: 'PE', name: 'Perú' }]} value={draft.countryCode} disabled emptyText="Perú" onChange={() => undefined} />
      <SelectField
        fieldId={idOf('taxAffectationTypeCode')}
        label={T.affectation}
        required={required}
        emptyText={required ? 'Seleccionar' : T.noAffectation}
        options={affectations}
        value={draft.taxAffectationTypeCode}
        error={errors.taxAffectationTypeCode}
        disabled={readOnly}
        onChange={(event) => onChange({ taxAffectationTypeCode: event.target.value }, 'taxAffectationTypeCode')}
      />
      <SelectField
        fieldId={idOf('detractionCode')}
        label={T.detraction}
        emptyText={T.noDetraction}
        options={detractions}
        value={draft.detractionCode}
        error={errors.detractionCode}
        disabled={readOnly}
        onChange={(event) => onChange({ detractionCode: event.target.value }, 'detractionCode')}
      />
      <DateField
        fieldId={idOf('validFrom')}
        label={T.taxFrom}
        help={T.taxFromHelp}
        value={draft.validFrom}
        error={errors.validFrom}
        onValueChange={(value) => onChange({ validFrom: value }, 'validFrom')}
      />
    </>
  );
}

/** Opciones del tipo de rol exigido al proveedor: los activos de C-02. */
export function supplierRoleOptions(catalogs: ServiceCatalogs): SelectOption[] {
  return [...catalogs.roleTypes.values()].filter((type) => type.isActive).map((type) => ({ id: type.code, name: `${type.name} (${type.code})` }));
}
