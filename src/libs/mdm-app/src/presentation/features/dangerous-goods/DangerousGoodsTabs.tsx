import { hasProblemCode, type DangerousGoodsClass, type DangerousGoodsDivision } from '@mdm/contracts';
import { ChoiceChip } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { logisticsQueries, type LogisticsCache } from '../../../application/logistics-queries.ts';
import { observedReason } from '../../../domain/dangerous-goods.ts';
import { isPendingValidation } from '../../../domain/logistics-catalog.ts';
import type { FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { StatusTag } from '../../common/StatusTag.tsx';
import { dangerousGoodsDivisionsByClassPath } from '../../mdm-roots.ts';
import type { CatalogColumn, CatalogFilterState } from '../logistics-catalog/CatalogList.tsx';
import { CatalogTab, type CatalogQuery } from '../logistics-catalog/CatalogTab.tsx';
import type { ExplainedRejection } from '../logistics-catalog/ToggleCatalogDialog.tsx';
import { DangerousGoodsClassDialog } from './DangerousGoodsClassDialog.tsx';
import { DangerousGoodsDivisionDialog } from './DangerousGoodsDivisionDialog.tsx';
import {
  CATEGORY_FILTER_TEXTS,
  CLASS_DONE_TEXTS,
  CLASS_TEXTS,
  DANGEROUS_GOODS_COLUMNS as C,
  DANGEROUS_GOODS_STATE_TEXTS as S,
  DANGEROUS_GOODS_TOGGLE_TEXTS as G,
  DIVISION_DIALOG_TEXTS,
  DIVISION_TEXTS,
} from './texts.ts';

/** Lo que cada pestaña recibe de la pantalla: permisos, «hoy», la caché, el foco de reserva y su filtro. */
export interface DangerousGoodsTabProps {
  readonly canMaintain: boolean;
  readonly canValidate: boolean;
  readonly today: string;
  readonly cache: LogisticsCache;
  readonly fallback: FocusTarget;
  readonly filter: { readonly value: CatalogFilterState; readonly onChange: (next: CatalogFilterState) => void };
}

function queryOf<T>(result: { readonly data: { readonly items: readonly T[] } | undefined; readonly isFetching: boolean; readonly error: unknown; readonly refetch: () => unknown; readonly dataUpdatedAt: number }): CatalogQuery<T> {
  return { data: result.data?.items, isFetching: result.isFetching, error: result.error, refetch: () => void result.refetch(), updatedAt: result.dataUpdatedAt };
}

type Gender = 'feminine' | 'masculine';

interface StatusProps {
  readonly item: DangerousGoodsClass | DangerousGoodsDivision;
  readonly gender: Gender;
  readonly today: string;
  /** Por qué el IMO está observado, si lo está. */
  readonly observed?: 'expired' | 'outsideClass' | null;
}

/**
 * Estado de la fila: «Activa/Activo», «Inactiva/Inactivo» o «Pendiente de validar», con icono y texto (WCAG 1.4.1); lo
 * observado y lo que aún no empieza, debajo; y el motivo de la última desactivación de lo inactivo.
 */
export function DangerousGoodsStatus({ item, gender, today, observed = null }: StatusProps) {
  if (isPendingValidation(item)) return <StatusTag tone="attention" icon="hourglass_top" text={S.pending} />;
  if (item.status !== 'Active') {
    return (
      <span className="flex flex-col items-start gap-1">
        <StatusTag tone="quiet" icon="pause" text={S.inactive[gender]} />
        {item.deactivationReason !== null && <span className="text-body-small text-on-surface-variant">{S.reason(item.deactivationReason)}</span>}
      </span>
    );
  }
  const expired = observed === 'expired' || (item.validTo !== null && item.validTo < today);
  return (
    <span className="flex flex-col items-start gap-1">
      <StatusTag tone="ready" icon="check_circle" text={S.active[gender]} />
      {expired && item.validTo !== null && <StatusTag tone="attention" icon="schedule" text={S.expired(item.validTo)} />}
      {!expired && observed === 'outsideClass' && <StatusTag tone="attention" icon="schedule" text={S.outsideClass} />}
      {item.validFrom !== null && item.validFrom > today && <span className="text-body-small text-on-surface-variant">{S.starts(item.validFrom)}</span>}
    </span>
  );
}

/** «2/3» con su sentido para el lector de pantalla: enlaza a los IMO de la categoría. */
function DivisionCountCell({ item }: { readonly item: DangerousGoodsClass }) {
  return (
    <Link to={dangerousGoodsDivisionsByClassPath(item.code)} className="whitespace-nowrap text-primary tabular-nums underline underline-offset-4">
      {S.activeCount(item.activeDivisionCount, item.divisionCount)}
      <span className="sr-only">. {S.activeCountLabel(item.activeDivisionCount, item.divisionCount)}</span>
    </Link>
  );
}

/**
 * Pestaña «Categorías» (DG-01 a DG-05): las nueve clases de peligro con su código, nombre, IMO activos de su total y
 * estado. Sin «Nueva»: llegan por la siembra o la importación (§3.7). Desactivar pide el motivo opcional y avisa si le
 * quedan IMO activos; el `409` `in_use` se explica con el número que tiene la pantalla.
 */
export function DangerousGoodsClassesTab({ canMaintain, canValidate, today, cache, fallback, filter }: DangerousGoodsTabProps) {
  const gateway = useMdmGateway();
  const query = queryOf(useQuery(logisticsQueries.dangerousGoodsClasses(gateway)));
  const columns: ReadonlyArray<CatalogColumn<DangerousGoodsClass>> = [{ id: 'divisions', heading: C.divisions, inMedium: true, cell: (item) => <DivisionCountCell item={item} /> }];

  const explain =
    (item: DangerousGoodsClass) =>
    (error: unknown): ExplainedRejection | null =>
      hasProblemCode(error, 'logistics.dangerous_goods_class_in_use')
        ? {
            title: G.classInUseRejected,
            hint: G.classInUseHint,
            action: (
              <Link to={dangerousGoodsDivisionsByClassPath(item.code)} className="text-label-large text-primary underline underline-offset-4">
                {S.activeCountLabel(item.activeDivisionCount, item.divisionCount)}
              </Link>
            ),
          }
        : null;

  return (
    <CatalogTab
      kind="dangerous-goods-class"
      query={query}
      texts={CLASS_TEXTS}
      columns={columns}
      creatable={false}
      writes={{
        activateId: 'DG-04',
        deactivateId: 'DG-05',
        activate: (code, version) => gateway.activateDangerousGoodsClass(code, version),
        deactivate: (code, version, reason) => gateway.deactivateDangerousGoodsClass(code, { reason }, version),
        reload: cache.reloadDangerousGoodsClass,
      }}
      canMaintain={canMaintain}
      canValidate={canValidate}
      today={today}
      afterWrite={cache.afterWrite}
      fallback={fallback}
      filter={filter}
      notFoundSubject="la categoría IMO"
      createdText={(code) => code}
      toggleLines={(item) => ({ deactivateLine: G.classDeactivateLine, deactivateWarning: item.activeDivisionCount > 0 ? G.classInUse(item.activeDivisionCount) : null })}
      explain={explain}
      statusCell={(item) => <DangerousGoodsStatus item={item} gender="feminine" today={today} />}
      extraDetails={(item) => [{ label: C.description, value: item.description ?? '—' }]}
      deactivateReason={{ label: G.reason, help: G.reasonHelp }}
      validateBody={G.validateClassesBody}
      doneTexts={CLASS_DONE_TEXTS}
      renderForm={(props) => <DangerousGoodsClassDialog {...props} cache={cache} />}
    />
  );
}

interface DivisionsTabProps extends DangerousGoodsTabProps {
  /** Categoría del filtro (de la dirección, `?categoria=`), ya validada contra el catálogo; `null`, todas. */
  readonly classCode: string | null;
  readonly onClassChange: (classCode: string | null) => void;
}

/**
 * Pestaña «IMO» (DD-01 a DD-06): código, nombre, descripción, categoría y estado, filtrable por categoría con un chip.
 * «Nuevo IMO» propone el código según la categoría; activar exige la categoría activa y el `409` lo dice con su nombre.
 */
export function DangerousGoodsDivisionsTab({ canMaintain, canValidate, today, cache, fallback, filter, classCode, onClassChange }: DivisionsTabProps) {
  const gateway = useMdmGateway();
  const query = queryOf(useQuery(logisticsQueries.dangerousGoodsDivisions(gateway)));
  const classes = useQuery(logisticsQueries.dangerousGoodsClasses(gateway)).data?.items ?? [];
  const classOf = (code: string) => classes.find((cls) => cls.code === code);
  const label = (code: string): string => CATEGORY_FILTER_TEXTS.option(code, classOf(code)?.name ?? code);

  const columns: ReadonlyArray<CatalogColumn<DangerousGoodsDivision>> = [
    { id: 'category', heading: C.category, inMedium: true, cell: (item) => <span>{label(item.classCode)}</span> },
    {
      id: 'description',
      heading: C.description,
      cell: (item) => (item.description === null ? <span className="text-on-surface-variant">—</span> : <span className="line-clamp-2 max-w-prose text-body-medium">{item.description}</span>),
      // La hoja de detalles muestra la descripción entera: la fila la recorta a dos líneas.
      detail: (item) => item.description ?? '—',
    },
  ];

  const explain =
    (item: DangerousGoodsDivision) =>
    (error: unknown): ExplainedRejection | null =>
      hasProblemCode(error, 'logistics.dangerous_goods_class_inactive') ? { title: G.divisionClassInactive(label(item.classCode)), hint: G.divisionClassInactiveHint } : null;

  const chip = (
    <ChoiceChip
      label={CATEGORY_FILTER_TEXTS.label}
      anyText={CATEGORY_FILTER_TEXTS.any}
      options={classes.map((cls) => ({ id: cls.code, name: CATEGORY_FILTER_TEXTS.option(cls.code, cls.name) }))}
      value={classCode}
      onChange={onClassChange}
    />
  );

  return (
    <CatalogTab
      kind="dangerous-goods-division"
      query={query}
      texts={DIVISION_TEXTS}
      columns={columns}
      preFilter={{ accepts: (item) => classCode === null || item.classCode === classCode, chip }}
      writes={{
        activateId: 'DD-05',
        deactivateId: 'DD-06',
        activate: (code, version) => gateway.activateDangerousGoodsDivision(code, version),
        deactivate: (code, version, reason) => gateway.deactivateDangerousGoodsDivision(code, { reason }, version),
        reload: cache.reloadDangerousGoodsDivision,
      }}
      canMaintain={canMaintain}
      canValidate={canValidate}
      today={today}
      afterWrite={cache.afterWrite}
      fallback={fallback}
      filter={filter}
      notFoundSubject="el IMO"
      createdText={DIVISION_DIALOG_TEXTS.created}
      toggleLines={() => ({ deactivateLine: G.divisionDeactivateLine })}
      explain={explain}
      statusCell={(item) => <DangerousGoodsStatus item={item} gender="masculine" today={today} observed={observedReason(item, classOf(item.classCode), today)} />}
      deactivateReason={{ label: G.reason, help: G.reasonHelp }}
      validateBody={G.validateDivisionsBody}
      renderForm={(props) => <DangerousGoodsDivisionDialog {...props} classes={classes} initialClassCode={classCode} cache={cache} />}
    />
  );
}
