import { USAGE_KINDS, type Service, type ServiceUsage, type TaxTreatment } from '@mdm/contracts';
import {
  ActionMenu,
  Button,
  CollectionView,
  DetailsSheet,
  InlineNotice,
  formatCivilDate,
  joinClasses,
  type CollectionColumn,
  type MenuItem,
} from '@suite/ui';
import { useCountryName } from '../../../application/countries.ts';
import { canRemoveUsage, type CommandState } from '../../../domain/service-policy.ts';
import { USAGE_ORDER, isEndable } from '../../../domain/service-state.ts';
import { RowCodeButton, rowCodeTarget, useRowDetails } from '../../common/RowCodeButton.tsx';
import type { OpenServiceDialog } from './dialogs/service-dialog.ts';
import { UsageStatusTag } from './ServiceTags.tsx';
import { DETAIL_TEXTS, USAGE_LABEL, USAGE_TEXTS as T } from './texts.ts';
import type { ServiceCatalogs } from './use-service-catalogs.ts';
import { useListView } from '../../common/use-list-view.ts';

interface Props {
  readonly service: Service;
  readonly catalogs: ServiceCatalogs;
  readonly today: string;
  /** Usos y tributación (S-13 a S-20): `null` si no se ofrecen; bloqueados con motivo si la solicitud los congela. */
  readonly edit: CommandState | null;
  /** Bloquear o desbloquear un uso (S-16, S-17). */
  readonly canToggle: boolean;
  readonly open: OpenServiceDialog;
}

/** Botón de las acciones de una fila: el foco vuelve a él al cerrar el diálogo. */
export function treatmentMenuSelector(treatmentId: string): string {
  return `[data-treatment-menu="${treatmentId}"] button[aria-haspopup="menu"]`;
}

function trigger(selector: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(selector);
}

function affectationText(treatment: TaxTreatment, catalogs: ServiceCatalogs): string {
  const affectation = catalogs.affectations.get(treatment.taxAffectationTypeCode);
  return affectation === undefined ? treatment.taxAffectationTypeCode : `${affectation.name} (${affectation.officialCode})`;
}

function detractionText(treatment: TaxTreatment, catalogs: ServiceCatalogs): string {
  if (treatment.detractionCode === null) return T.noDetraction;
  const detraction = catalogs.detractions.get(treatment.detractionCode);
  return detraction === undefined ? treatment.detractionCode : T.rate(`${detraction.name} (${detraction.officialCode})`, detraction.ratePercent);
}

/** Atributo de la afectación del tratamiento: el foco vuelve a ella al cerrar su hoja. */
const CODE_ATTRIBUTE = 'treatment-code';

/** El tratamiento abierto en su hoja de detalles, con el uso al que pertenece. */
interface ViewedTreatment {
  readonly usage: ServiceUsage;
  readonly treatment: TaxTreatment;
}

/** La afectación abre la hoja de detalles del tratamiento: no se edita (se vence o, en borrador, se elimina). */
type OpenTreatment = (usage: ServiceUsage, treatment: TaxTreatment) => void;

/** Los datos del tratamiento en una hoja de detalles de solo lectura, con los formatos de la fila. */
function TreatmentDetails({ usage, treatment, catalogs, onClose }: ViewedTreatment & { readonly catalogs: ServiceCatalogs; readonly onClose: () => void }) {
  const countryName = useCountryName();
  const affectationName = affectationText(treatment, catalogs);
  const items = [
    { label: T.usage, value: USAGE_LABEL[usage.kind] },
    { label: T.country, value: countryName(treatment.countryCode) },
    { label: T.affectation, value: affectationName },
    { label: T.detraction, value: detractionText(treatment, catalogs) },
    { label: T.from, value: formatCivilDate(treatment.validFrom) },
    { label: T.to, value: treatment.validTo === null ? T.noEnd : formatCivilDate(treatment.validTo) },
    { label: T.current, value: treatment.isCurrent ? T.yes : T.no },
  ];
  return <DetailsSheet title={T.viewTitle(affectationName)} items={items} onClose={onClose} />;
}

interface TreatmentRowProps {
  readonly usage: ServiceUsage;
  readonly catalogs: ServiceCatalogs;
  readonly today: string;
  readonly editable: boolean;
  readonly draft: boolean;
  readonly open: OpenServiceDialog;
  readonly onOpen: OpenTreatment;
}

/** «Terminar» y «Quitar» del tratamiento, según el estado del uso y del servicio; sin acciones, nada. */
function TreatmentMenu({ usage, treatment, catalogs, today, editable, draft, open }: Omit<TreatmentRowProps, 'onOpen'> & { readonly treatment: TaxTreatment }) {
  const items: MenuItem[] = [];
  const menu = treatmentMenuSelector(treatment.id);
  if (editable && isEndable(treatment, today)) items.push({ id: 'end', label: T.endTreatment, onSelect: () => open({ kind: 'endTreatment', usage, treatment }, trigger(menu)) });
  if (editable && draft) items.push({ id: 'remove', label: T.removeTreatment, onSelect: () => open({ kind: 'removeTreatment', usage, treatment }, trigger(menu)) });
  if (items.length === 0) return null;
  return (
    <div data-treatment-menu={treatment.id}>
      <ActionMenu scrollable label={T.rowActions(affectationText(treatment, catalogs))} items={items} />
    </div>
  );
}

/** Tratamientos de un uso sobre `CollectionView` (G-1578): la afectación identifica la fila y no se oculta. */
function TreatmentsTable({ label, treatments, ...row }: TreatmentRowProps & { readonly label: string; readonly treatments: readonly TaxTreatment[] }) {
  const { usage, catalogs, onOpen } = row;
  const countryName = useCountryName();
  const columns: ReadonlyArray<CollectionColumn<TaxTreatment>> = [
    { id: 'country', label: T.country, primary: true, render: (treatment) => countryName(treatment.countryCode) },
    {
      id: 'affectation',
      label: T.affectation,
      required: true,
      render: (treatment) => (
        <RowCodeButton attribute={CODE_ATTRIBUTE} id={treatment.id} onOpen={() => onOpen(usage, treatment)}>
          {affectationText(treatment, catalogs)}
        </RowCodeButton>
      ),
    },
    {
      id: 'detraction',
      label: T.detraction,
      primary: true,
      render: (treatment) => <span className={joinClasses(treatment.detractionCode === null && 'text-on-surface-variant')}>{detractionText(treatment, catalogs)}</span>,
    },
    { id: 'from', label: T.from, cellClassName: 'whitespace-nowrap tabular-nums', render: (treatment) => formatCivilDate(treatment.validFrom) },
    {
      id: 'to',
      label: T.to,
      cellClassName: 'whitespace-nowrap tabular-nums',
      render: (treatment) => (treatment.validTo === null ? <span className="text-on-surface-variant">{T.noEnd}</span> : formatCivilDate(treatment.validTo)),
    },
    { id: 'current', label: T.current, primary: true, render: (treatment) => (treatment.isCurrent ? T.yes : T.no) },
  ];
  const preference = useListView('servicio.tratamientos', columns);
  return (
    <CollectionView
      label={label}
      rows={treatments}
      rowKey={(treatment) => treatment.id}
      columns={columns}
      preference={preference}
      rowActions={{ label: T.rowActionsLabel, render: (treatment) => <TreatmentMenu treatment={treatment} {...row} /> }}
    />
  );
}

function SupplierRole({ usage, catalogs, editable, open }: { readonly usage: ServiceUsage; readonly catalogs: ServiceCatalogs; readonly editable: boolean; readonly open: OpenServiceDialog }) {
  const supplier = usage.requiredSupplierRoleTypeCode;
  const supplierName = supplier === null ? T.noSupplierRole : (catalogs.roleTypes.get(supplier)?.name ?? supplier);
  return (
    <p className="flex flex-wrap items-center gap-2 text-body-medium">
      <span className="text-on-surface-variant">{T.supplierRole}:</span>
      <span>{supplierName}</span>
      {editable && (
        <Button className="h-8" onClick={(event) => open({ kind: 'supplierRole', usage }, event.currentTarget)}>
          {T.changeSupplierRole}
        </Button>
      )}
    </p>
  );
}

function UsageActions({ service, usage, editable, canToggle, open }: { readonly service: Service; readonly usage: ServiceUsage; readonly editable: boolean; readonly canToggle: boolean; readonly open: OpenServiceDialog }) {
  if (!editable && !canToggle) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {editable && (
        <Button variant="tonal" onClick={(event) => open({ kind: 'addTreatment', usage }, event.currentTarget)}>
          {T.addTreatment}
        </Button>
      )}
      {canToggle && (
        <Button variant="outlined" onClick={(event) => open({ kind: 'toggleUsage', usage }, event.currentTarget)}>
          {usage.status === 'Blocked' ? T.unblockUsage : T.blockUsage}
        </Button>
      )}
      {editable && canRemoveUsage(service, usage) && <Button onClick={(event) => open({ kind: 'removeUsage', usage }, event.currentTarget)}>{T.removeUsage}</Button>}
    </div>
  );
}

function UsageSection({ service, usage, catalogs, today, edit, canToggle, open, onOpen }: Omit<Props, 'service'> & { readonly service: Service; readonly usage: ServiceUsage; readonly onOpen: OpenTreatment }) {
  const label = USAGE_LABEL[usage.kind];
  const editable = edit?.kind === 'available';
  const headingId = `uso-${usage.kind}`;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-md border border-outline-variant p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h3 id={headingId} className="text-title-medium">
          {T.heading(label)}
        </h3>
        <UsageStatusTag status={usage.status} />
      </div>
      {usage.status === 'Blocked' && service.status === 'Active' && <InlineNotice severity="warning">{T.usageBlockedWarning(label)}</InlineNotice>}
      {usage.kind === 'PURCHASE' && <SupplierRole usage={usage} catalogs={catalogs} editable={editable} open={open} />}
      {usage.taxTreatments.length === 0 ? (
        <p className="text-body-medium text-on-surface-variant">{T.noTreatments}</p>
      ) : (
        <TreatmentsTable
          label={T.treatmentsCaption(label)}
          treatments={usage.taxTreatments}
          usage={usage}
          catalogs={catalogs}
          today={today}
          editable={editable}
          draft={service.status === 'Draft'}
          open={open}
          onOpen={onOpen}
        />
      )}
      <UsageActions service={service} usage={usage} editable={editable} canToggle={canToggle} open={open} />
    </section>
  );
}

/**
 * Pestaña «Usos y tributación» (UI-MDM-003 §3): una sección por uso con su estado, el tipo de rol exigido al
 * proveedor (compra) y la tabla de tratamientos por país con vigencia. Sin precio, moneda ni cuenta: el texto de apoyo
 * lo dice (D-056, ADR-0267 D3 y D4). Con la solicitud pendiente, todo queda congelado y se explica.
 */
export function ServiceUsagesPanel(props: Props) {
  const { service, edit, open } = props;
  const usages = USAGE_ORDER.flatMap((kind) => service.usages.filter((usage) => usage.kind === kind));
  const missing = USAGE_KINDS.find((kind) => !service.usages.some((usage) => usage.kind === kind));
  const details = useRowDetails<ViewedTreatment>();
  // La afectación abre la hoja de detalles del tratamiento (ninguno se edita); al cerrar, el foco vuelve a ella.
  const onOpen: OpenTreatment = (usage, treatment) => details.open({ usage, treatment }, rowCodeTarget(CODE_ATTRIBUTE, treatment.id));
  return (
    <div className="flex flex-col gap-4">
      <p className="text-body-medium text-on-surface-variant">{T.intro}</p>
      {edit?.kind === 'blocked' && <InlineNotice severity="info">{DETAIL_TEXTS.blockedByPending}</InlineNotice>}
      {usages.map((usage) => (
        <UsageSection key={usage.kind} {...props} usage={usage} onOpen={onOpen} />
      ))}
      {missing !== undefined && edit?.kind === 'available' && (
        <Button variant="tonal" className="self-start" onClick={(event) => open({ kind: 'addUsage' }, event.currentTarget)}>
          {T.addUsage}
        </Button>
      )}
      {details.dialog !== null && <TreatmentDetails {...details.dialog} catalogs={props.catalogs} onClose={details.close} />}
    </div>
  );
}
