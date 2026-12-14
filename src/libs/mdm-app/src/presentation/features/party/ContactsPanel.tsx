import type { ContactStatusFilter, Establishment, PartyContact } from '@mdm/contracts';
import {
  ActionMenu,
  CollectionView,
  DetailsSheet,
  EmptyState,
  LoadError,
  LoadingBar,
  Skeleton,
  useCollectionViewPreference,
  useWindowSizeClass,
  viewPreferenceKey,
  type CollectionColumn,
  type MenuItem,
} from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import type { FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { RowCodeButton, rowCodeTarget, useRowDetails } from '../../common/RowCodeButton.tsx';
import { SecondaryTabs, secondaryTabId } from '../../common/SecondaryTabs.tsx';
import { SectionToolbar, type SectionAction } from '../../common/SectionToolbar.tsx';
import { StatusTag } from '../../common/StatusTag.tsx';
import { CONTACT_TEXTS as T, contactName } from './contact-texts.ts';

type FilterId = 'active' | 'inactive' | 'all';

const FILTERS: ReadonlyArray<{ readonly id: FilterId; readonly label: string; readonly status: ContactStatusFilter | null; readonly empty: string }> = [
  { id: 'active', label: T.filters.active, status: 'active', empty: T.noneActive },
  { id: 'inactive', label: T.filters.inactive, status: 'inactive', empty: T.noneInactive },
  { id: 'all', label: T.filters.all, status: null, empty: T.noneAll },
];

/** Qué puede hacer la persona con cada contacto (ya resuelto por rol y estado de la organización). */
export interface ContactRowActions {
  /** `null`: no se ofrece. `returnFocusTo`: adónde vuelve el foco si no lo abrió el menú de la fila (el nombre del contacto). */
  readonly onEdit: ((contact: PartyContact, returnFocusTo?: FocusTarget) => void) | null;
  readonly onDeactivate: ((contact: PartyContact) => void) | null;
}

interface Props extends ContactRowActions {
  readonly partyId: string;
  readonly code: string;
  readonly establishments: readonly Establishment[];
  /** «Agregar contacto»: `null` si no se ofrece (sin permiso o solo lectura); bloqueada con la organización suspendida. */
  readonly add: SectionAction | null;
}

/** Selector del botón del menú de un contacto: el foco vuelve a él al cerrar un diálogo. */
export function contactMenuSelector(contactId: string): string {
  return `[data-contact-menu="${contactId}"] button[aria-haspopup="menu"]`;
}

type Names = Readonly<Record<string, string>>;

/** Nombres del catálogo de tipos de contacto por código. */
function useTypeNames(): Names {
  const gateway = useMdmGateway();
  const types = useQuery(mdmQueries.contactTypes(gateway));
  return Object.fromEntries((types.data?.items ?? []).map((type) => [type.code, type.name]));
}

/** Atributo del nombre del contacto: el foco vuelve a él al cerrar su hoja. */
const CODE_ATTRIBUTE = 'contact-code';

/** El nombre del contacto abre su hoja: la de edición para quien puede editarlo; la de detalles para quien no. */
type OpenContact = (contact: PartyContact) => void;

function NameButton({ contact, onOpen }: { readonly contact: PartyContact; readonly onOpen: OpenContact }) {
  return (
    <RowCodeButton attribute={CODE_ATTRIBUTE} id={contact.id} onOpen={() => onOpen(contact)}>
      {contactName(contact)}
    </RowCodeButton>
  );
}

function establishmentText(contact: PartyContact, establishments: readonly Establishment[]): string {
  if (contact.establishmentId === null) return T.noEstablishment;
  const establishment = establishments.find((item) => item.id === contact.establishmentId);
  if (establishment === undefined) return T.none;
  const name = `${establishment.code} · ${establishment.name}`;
  return establishment.isClosed ? T.closedEstablishment(name) : name;
}

/** Un dato ausente se lee «Sin dato» y se ve como una raya (el color no es lo único). */
function Value({ value, link }: { readonly value: string | null; readonly link?: string }) {
  if (value === null) {
    return (
      <span className="text-on-surface-variant">
        <span aria-hidden="true">—</span>
        <span className="sr-only">{T.none}</span>
      </span>
    );
  }
  return link === undefined ? (
    <span className="break-all tabular-nums">{value}</span>
  ) : (
    <a href={link} className="break-all text-primary underline tabular-nums">
      {value}
    </a>
  );
}

function ContactStatus({ contact }: { readonly contact: PartyContact }) {
  if (contact.status === 'Inactive') return <StatusTag tone="quiet" icon="pause" text={T.inactive} />;
  // La vigencia no es el estado: un contacto activo con la vigencia vencida o futura se dice (§3.10).
  return contact.isCurrent ? <StatusTag tone="ready" icon="check_circle" text={T.active} /> : <StatusTag tone="attention" icon="schedule" text={T.notCurrent} />;
}

function RowMenu({ contact, onEdit, onDeactivate }: { readonly contact: PartyContact } & ContactRowActions) {
  // Un contacto inactivo no se cambia ni se reactiva (P-28 `party_contact.inactive`): sin menú.
  if (contact.status !== 'Active') return null;
  const items: MenuItem[] = [
    ...(onEdit === null ? [] : [{ id: 'edit', label: T.edit, onSelect: () => onEdit(contact) }]),
    ...(onDeactivate === null ? [] : [{ id: 'deactivate', label: T.deactivate, onSelect: () => onDeactivate(contact) }]),
  ];
  if (items.length === 0) return null;
  return (
    <div data-contact-menu={contact.id}>
      <ActionMenu scrollable label={T.moreActions(contactName(contact))} items={items} />
    </div>
  );
}

interface ListProps extends ContactRowActions {
  readonly code: string;
  readonly items: readonly PartyContact[];
  readonly typeNames: Names;
  readonly establishments: readonly Establishment[];
  readonly onOpen: OpenContact;
}

/**
 * Contactos de la ficha sobre `CollectionView` (G-1578): tipo, nombre, cargo, correo, teléfono, establecimiento, principal
 * y estado (UI-MDM-001 §3.3), con columnas elegibles por usuario. El nombre identifica la fila y no se oculta.
 */
function ContactsTable({ code, items, typeNames, establishments, onOpen, ...actions }: ListProps) {
  const session = useMdmSession();
  const withActions = actions.onEdit !== null || actions.onDeactivate !== null;
  const columns: ReadonlyArray<CollectionColumn<PartyContact>> = [
    { id: 'type', label: T.columns.type, primary: true, cellClassName: 'whitespace-nowrap', render: (contact) => typeNames[contact.contactTypeCode] ?? contact.contactTypeCode },
    { id: 'name', label: T.columns.name, required: true, render: (contact) => <NameButton contact={contact} onOpen={onOpen} /> },
    { id: 'jobTitle', label: T.columns.jobTitle, render: (contact) => <Value value={contact.jobTitle} /> },
    { id: 'email', label: T.columns.email, primary: true, render: (contact) => <Value value={contact.email} {...(contact.email === null ? {} : { link: `mailto:${contact.email}` })} /> },
    {
      id: 'phone',
      label: T.columns.phone,
      primary: true,
      cellClassName: 'whitespace-nowrap',
      render: (contact) => <Value value={contact.phone} {...(contact.phone === null ? {} : { link: `tel:${contact.phone}` })} />,
    },
    { id: 'establishment', label: T.columns.establishment, render: (contact) => establishmentText(contact, establishments) },
    { id: 'primary', label: T.columns.primary, render: (contact) => (contact.isPrimary ? T.primary : T.notPrimary) },
    { id: 'status', label: T.columns.status, primary: true, render: (contact) => <ContactStatus contact={contact} /> },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.ficha.contactos', session.userId), columns });
  return (
    <CollectionView
      label={T.caption(code, items.length)}
      rows={items}
      rowKey={(contact) => contact.id}
      columns={columns}
      preference={preference}
      rowHeader
      rowActions={withActions ? { label: T.rowActions, render: (contact) => <RowMenu contact={contact} {...actions} /> } : undefined}
    />
  );
}

/** Tarjetas en `compact`: sin tablas a 320 px (WCAG 1.4.10). */
function ContactCards({ code, items, typeNames, establishments, onOpen, ...actions }: ListProps) {
  return (
    <ul aria-label={T.heading(code)} className="flex flex-col gap-2">
      {items.map((contact) => {
        const pairs: ReadonlyArray<readonly [string, ReactNode]> = [
          [T.columns.jobTitle, <Value key="job" value={contact.jobTitle} />],
          [T.columns.email, <Value key="email" value={contact.email} {...(contact.email === null ? {} : { link: `mailto:${contact.email}` })} />],
          [T.columns.phone, <Value key="phone" value={contact.phone} {...(contact.phone === null ? {} : { link: `tel:${contact.phone}` })} />],
          [T.columns.establishment, establishmentText(contact, establishments)],
          [T.columns.primary, contact.isPrimary ? T.primary : T.notPrimary],
        ];
        return (
          <li key={contact.id} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-title-medium break-words">
                <NameButton contact={contact} onOpen={onOpen} />
              </span>
              <span className="text-body-medium text-on-surface-variant">{typeNames[contact.contactTypeCode] ?? contact.contactTypeCode}</span>
              <dl className="flex flex-col text-body-medium">
                {pairs.map(([term, value]) => (
                  <div key={term} className="flex flex-wrap gap-x-2">
                    <dt className="text-on-surface-variant">{term}</dt>
                    <dd className="min-w-0">{value}</dd>
                  </div>
                ))}
              </dl>
              <span>
                <ContactStatus contact={contact} />
              </span>
            </div>
            <RowMenu contact={contact} {...actions} />
          </li>
        );
      })}
    </ul>
  );
}

interface BodyProps extends ContactRowActions {
  readonly code: string;
  readonly onOpen: OpenContact;
  readonly list: readonly PartyContact[] | undefined;
  readonly error: unknown;
  readonly onRetry: () => void;
  readonly empty: string;
  readonly establishments: readonly Establishment[];
}

/** Cargando, error (solo en esta sección), vacío por filtro o la lista: tabla desde `medium`, tarjetas por debajo. */
function ListBody({ code, list, error, onRetry, empty, establishments, ...actions }: BodyProps) {
  const sizeClass = useWindowSizeClass();
  const typeNames = useTypeNames();
  if (error !== null) return <LoadError subject={T.loadingSubject} error={error} onRetry={onRetry} />;
  if (list === undefined) {
    return (
      <>
        <LoadingBar subject={T.loadingSubject} />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </>
    );
  }
  if (list.length === 0) return <EmptyState placement="sheet" icon="person" title={empty} announce />;
  const props = { code, items: list, typeNames, establishments, ...actions };
  return sizeClass === 'compact' ? <ContactCards {...props} /> : <ContactsTable {...props} />;
}

/** «Ver» de quien no edita el contacto: sus datos en una hoja de detalles de solo lectura, con los formatos de la fila. */
function ContactDetails({ contact, establishments, onClose }: { readonly contact: PartyContact; readonly establishments: readonly Establishment[]; readonly onClose: () => void }) {
  const typeNames = useTypeNames();
  const items = [
    { label: T.columns.type, value: typeNames[contact.contactTypeCode] ?? contact.contactTypeCode },
    { label: T.columns.name, value: contactName(contact) },
    { label: T.columns.jobTitle, value: <Value value={contact.jobTitle} /> },
    { label: T.columns.email, value: <Value value={contact.email} {...(contact.email === null ? {} : { link: `mailto:${contact.email}` })} /> },
    { label: T.columns.phone, value: <Value value={contact.phone} {...(contact.phone === null ? {} : { link: `tel:${contact.phone}` })} /> },
    { label: T.columns.establishment, value: establishmentText(contact, establishments) },
    { label: T.columns.primary, value: contact.isPrimary ? T.primary : T.notPrimary },
    { label: T.columns.validity, value: T.validity(contact.validFrom, contact.validTo) },
    { label: T.columns.status, value: <ContactStatus contact={contact} /> },
  ];
  return <DetailsSheet title={T.viewTitle(contactName(contact))} items={items} onClose={onClose} />;
}

/**
 * Sección «Contactos» de la ficha (API-MDM-002 0.20.0 §3.10, ADR-0294): solo para organizaciones y con `contact.read`
 * (P-26 tiene su propio permiso). Filtro «Activos · Inactivos · Todos», tabla o tarjetas, «Agregar contacto» y, por
 * fila activa, «Editar» y «Desactivar» con `contact.maintain`. Aviso discreto de dato personal (Ley 29733). Un error al
 * leer se queda en esta sección; el resto de la ficha sigue.
 */
export function ContactsPanel({ partyId, code, establishments, add, onEdit, onDeactivate }: Props) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const [filterId, setFilterId] = useState<FilterId>('active');
  const filter = FILTERS.find((item) => item.id === filterId) ?? FILTERS[0];
  const list = useQuery(mdmQueries.contacts(gateway, role, partyId, filter === undefined ? 'active' : filter.status));
  const details = useRowDetails<PartyContact>();
  // El nombre abre la hoja del contacto: la de edición si su menú ofrece «Editar» (contacto activo y permiso); si no, la
  // de detalles. Al cerrar, el foco vuelve al nombre.
  const onOpen: OpenContact = (contact) => {
    const back = rowCodeTarget(CODE_ATTRIBUTE, contact.id);
    if (onEdit !== null && contact.status === 'Active') onEdit(contact, back);
    else details.open(contact, back);
  };
  const baseId = `mdm-contactos-${partyId}`;
  const panelId = `${baseId}-panel`;
  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-prose text-body-small text-on-surface-variant">{T.privacy}</p>
      <SectionToolbar
        action={add}
        filter={<SecondaryTabs label={T.filter} baseId={baseId} panelId={panelId} items={FILTERS} value={filterId} onChange={(id) => setFilterId(id)} />}
      />
      <div role="tabpanel" id={panelId} aria-labelledby={secondaryTabId(baseId, filterId)} className="flex flex-col gap-4">
        <ListBody
          code={code}
          list={list.data}
          error={list.isError ? list.error : null}
          onRetry={() => void list.refetch()}
          empty={filter?.empty ?? T.noneAll}
          establishments={establishments}
          onEdit={onEdit}
          onDeactivate={onDeactivate}
          onOpen={onOpen}
        />
      </div>
      {details.dialog !== null && <ContactDetails contact={details.dialog} establishments={establishments} onClose={details.close} />}
    </div>
  );
}
