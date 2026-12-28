import type { PartyIdentifier } from '@mdm/contracts';
import {
  ActionMenu,
  Button,
  CollectionView,
  DetailsSheet,
  Switch,
  formatCivilDate,
  useCollectionViewPreference,
  useWindowSizeClass,
  viewPreferenceKey,
  type CollectionColumn,
} from '@suite/ui';
import { useState } from 'react';
import { useCountryName, useSchemeName } from '../../../application/countries.ts';
import { isExpired } from '../../../domain/party-policy.ts';
import { RowCodeButton, rowCodeTarget, useRowDetails } from '../../common/RowCodeButton.tsx';
import { IdentifierStatusTag, PrimaryTag } from './IdentifierStatusTag.tsx';
import { IDENTIFIER_TEXTS as T, SECTION_TEXTS } from './texts.ts';
import { useMdmSession } from '../../../application/session-context.ts';

interface Props {
  readonly code: string;
  readonly identifiers: readonly PartyIdentifier[];
  readonly today: string;
  /** `null` si la persona no puede agregar (o la organización es de solo lectura): el botón no se pinta. */
  readonly onAdd: ((trigger: HTMLElement) => void) | null;
  /** `null` si la persona no puede vencer: las filas no tienen menú. */
  readonly onExpire: ((identifier: PartyIdentifier) => void) | null;
}


/** Selector del contenedor del menú de una fila: el foco vuelve a su botón al cerrar el diálogo. */
export function identifierMenuSelector(identifierId: string): string {
  return `[data-identifier-menu="${identifierId}"] button`;
}

/** Atributo del valor del identificador: el foco vuelve a él al cerrar su hoja. */
const CODE_ATTRIBUTE = 'identifier-code';

/** El valor abre la hoja de detalles del identificador: nunca se edita (se agrega o se vence, US-MDM-006). */
type OpenIdentifier = (identifier: PartyIdentifier) => void;

function ValueButton({ identifier, onOpen, children }: { readonly identifier: PartyIdentifier; readonly onOpen: OpenIdentifier; readonly children: string }) {
  return (
    <RowCodeButton attribute={CODE_ATTRIBUTE} id={identifier.identifierId} onOpen={() => onOpen(identifier)}>
      {children}
    </RowCodeButton>
  );
}

/** Primario vigente primero; después, los más recientes. */
function byRelevance(a: PartyIdentifier, b: PartyIdentifier): number {
  const primary = Number(b.isPrimary && b.isCurrent) - Number(a.isPrimary && a.isCurrent);
  return primary !== 0 ? primary : b.validFrom.localeCompare(a.validFrom);
}

function RowMenu({ identifier, today, onExpire }: { readonly identifier: PartyIdentifier; readonly today: string; readonly onExpire: Props['onExpire'] }) {
  // Sin editar ni borrar: solo vencer, y nunca uno ya vencido (US-MDM-006).
  if (onExpire === null || isExpired(identifier, today)) return null;
  return (
    <div data-identifier-menu={identifier.identifierId}>
      <ActionMenu scrollable
        label={T.moreActions(identifier.schemeCode, identifier.value)}
        items={[
          {
            id: 'expire',
            label: T.expire,
            onSelect: () => onExpire(identifier),
          },
        ]}
      />
    </div>
  );
}

/** Identificadores de la ficha sobre `CollectionView` (G-1578): el valor identifica la fila y no se oculta. */
function IdentifiersTable({
  code,
  items,
  today,
  onExpire,
  onOpen,
}: {
  readonly code: string;
  readonly items: readonly PartyIdentifier[];
  readonly today: string;
  readonly onExpire: Props['onExpire'];
  readonly onOpen: OpenIdentifier;
}) {
  const session = useMdmSession();
  const countryNameOf = useCountryName();
  const schemeNameOf = useSchemeName();
  const columns: ReadonlyArray<CollectionColumn<PartyIdentifier>> = [
    { id: 'country', label: T.country, primary: true, render: (identifier) => countryNameOf(identifier.countryCode) },
    { id: 'scheme', label: T.scheme, primary: true, render: (identifier) => schemeNameOf(identifier.schemeCode) },
    {
      id: 'value',
      label: T.value,
      required: true,
      cellClassName: 'tabular-nums',
      render: (identifier) => (
        <ValueButton identifier={identifier} onOpen={onOpen}>
          {identifier.value}
        </ValueButton>
      ),
    },
    { id: 'primary', label: T.primary, render: (identifier) => (identifier.isPrimary ? <PrimaryTag /> : <span className="text-on-surface-variant">—</span>) },
    { id: 'from', label: T.from, cellClassName: 'tabular-nums', render: (identifier) => formatCivilDate(identifier.validFrom) },
    { id: 'to', label: T.to, cellClassName: 'tabular-nums', render: (identifier) => (identifier.validTo === null ? T.open : formatCivilDate(identifier.validTo)) },
    { id: 'status', label: T.status, primary: true, render: (identifier) => <IdentifierStatusTag identifier={identifier} /> },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.ficha.identificadores', session.userId), columns });
  return (
    <CollectionView
      label={SECTION_TEXTS.identifiersHeading(code)}
      rows={items}
      rowKey={(identifier) => identifier.identifierId}
      columns={columns}
      preference={preference}
      rowActions={{ label: T.rowActions, render: (identifier) => <RowMenu identifier={identifier} today={today} onExpire={onExpire} /> }}
    />
  );
}

function IdentifierCards({
  items,
  today,
  onExpire,
  onOpen,
}: {
  readonly items: readonly PartyIdentifier[];
  readonly today: string;
  readonly onExpire: Props['onExpire'];
  readonly onOpen: OpenIdentifier;
}) {
  const countryNameOf = useCountryName();
  const schemeNameOf = useSchemeName();
  return (
    <ul className="flex flex-col gap-2">
      {items.map((identifier) => (
        <li key={identifier.identifierId} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-title-medium tabular-nums">
              <ValueButton identifier={identifier} onOpen={onOpen}>{`${schemeNameOf(identifier.schemeCode)} ${identifier.value}`}</ValueButton>
            </span>
            <span className="flex flex-wrap gap-2">
              <IdentifierStatusTag identifier={identifier} />
              {identifier.isPrimary && <PrimaryTag />}
            </span>
            <span className="text-body-medium text-on-surface-variant tabular-nums">
              {`${countryNameOf(identifier.countryCode)} · ${formatCivilDate(identifier.validFrom)} – ${identifier.validTo === null ? T.open : formatCivilDate(identifier.validTo)}`}
            </span>
          </div>
          <RowMenu identifier={identifier} today={today} onExpire={onExpire} />
        </li>
      ))}
    </ul>
  );
}

/** Los datos del identificador en una hoja de detalles de solo lectura, con los formatos de la fila. */
function IdentifierDetails({ identifier, onClose }: { readonly identifier: PartyIdentifier; readonly onClose: () => void }) {
  const countryNameOf = useCountryName();
  const schemeNameOf = useSchemeName();
  const items = [
    { label: T.country, value: countryNameOf(identifier.countryCode) },
    { label: T.scheme, value: schemeNameOf(identifier.schemeCode) },
    { label: T.value, value: identifier.value },
    { label: T.primary, value: identifier.isPrimary ? <PrimaryTag /> : T.notPrimary },
    { label: T.from, value: formatCivilDate(identifier.validFrom) },
    { label: T.to, value: identifier.validTo === null ? T.open : formatCivilDate(identifier.validTo) },
    { label: T.status, value: <IdentifierStatusTag identifier={identifier} /> },
  ];
  return <DetailsSheet title={T.viewTitle(schemeNameOf(identifier.schemeCode), identifier.value)} items={items} onClose={onClose} />;
}

/**
 * Sección «Identificadores» (UX-MDM-001 §5.4; UI-MDM-001 §3.3): tabla desde `medium`, tarjetas en `compact`. Por
 * defecto oculta los vencidos («Mostrar vencidos», apagado). Se agrega o se vence; nunca se edita ni se borra.
 */
export function IdentifiersPanel({ code, identifiers, today, onAdd, onExpire }: Props) {
  const compact = useWindowSizeClass() === 'compact';
  const [showExpired, setShowExpired] = useState(false);
  const items = identifiers.filter((identifier) => showExpired || !isExpired(identifier, today)).toSorted(byRelevance);
  const hasExpired = identifiers.some((identifier) => isExpired(identifier, today));
  const details = useRowDetails<PartyIdentifier>();
  // El valor abre la hoja de detalles del identificador (ninguno se edita); al cerrar, el foco vuelve al valor.
  const onOpen: OpenIdentifier = (identifier) => details.open(identifier, rowCodeTarget(CODE_ATTRIBUTE, identifier.identifierId));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Switch label={T.showExpired} description={T.showExpiredHelp} active={showExpired} onChange={setShowExpired} className="min-w-64 flex-1" />
        {onAdd !== null && (
          <Button variant="tonal" onClick={(event) => onAdd(event.currentTarget)}>
            {T.add}
          </Button>
        )}
      </div>
      {items.length > 0 &&
        (compact ? (
          <IdentifierCards items={items} today={today} onExpire={onExpire} onOpen={onOpen} />
        ) : (
          <IdentifiersTable code={code} items={items} today={today} onExpire={onExpire} onOpen={onOpen} />
        ))}
      {items.length === 0 && <p className="text-body-medium text-on-surface-variant">{T.none}</p>}
      {showExpired && !hasExpired && (
        <p role="status" className="text-body-medium text-on-surface-variant">
          {T.noExpired}
        </p>
      )}
      {details.dialog !== null && <IdentifierDetails identifier={details.dialog} onClose={details.close} />}
    </div>
  );
}
