import { normalizePortInstitutionSearch, type PortInstitution } from '@mdm/contracts';
import { Button, ChoiceChip, InputChip, ListPage, ListSearchBar, useDocumentTitle, useWindowSizeClass, type ChoiceOption } from '@suite/ui';
import { PageHeader } from '@suite/header';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { portInstitutionQueries, usePortInstitutionCache, type PortInstitutionCache } from '../../../application/port-institution-queries.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import type { PickedInstitution, PickedPort } from '../../../domain/port-institution-form.ts';
import {
  EMPTY_PORT_INSTITUTION_SEARCH,
  hasPortInstitutionFilters,
  parsePortInstitutionSearch,
  portInstitutionOptionsCount,
  portInstitutionSearchIssue,
  portInstitutionSearchToParams,
  searchTextIssue,
  type PortInstitutionSearch,
} from '../../../domain/port-institution-search.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { useAdvancedSearch } from '../../common/use-advanced-search.ts';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { institutionLabel, portLabel } from './PortInstitutionPickers.tsx';
import { PortInstitutionImportSheet } from './PortInstitutionImportSheet.tsx';
import { PortInstitutionSearchDialog } from './PortInstitutionSearchDialog.tsx';
import { EditPortInstitutionSheet, NewPortInstitutionSheet, PortInstitutionDetailsSheet } from './PortInstitutionSheets.tsx';
import { TogglePortInstitutionDialog } from './TogglePortInstitutionDialog.tsx';
import { PORT_INSTITUTION_TEXTS as T } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';
import { Results, RowWarnings, codeSelector, menuSelector, type OnCommand, type OnOpen } from './PortInstitutionResults.tsx';

const statusOptions = (): readonly ChoiceOption[] => [
  { id: 'active', name: T.statusActive },
  { id: 'inactive', name: T.statusInactive },
];

/** El diálogo abierto de la pantalla: uno a la vez. */
type OpenDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'upload' }
  | { readonly kind: 'edit'; readonly item: PortInstitution }
  | { readonly kind: 'view'; readonly item: PortInstitution }
  | { readonly kind: 'toggle'; readonly item: PortInstitution; readonly action: 'deactivate' | 'activate' };

interface FilterLineProps {
  readonly search: PortInstitutionSearch;
  /** Puerto e institución aplicados; el nombre es `''` mientras no se conoce. */
  readonly port: PickedPort | null;
  readonly institution: PickedInstitution | null;
  readonly onChange: (next: Partial<PortInstitutionSearch>) => void;
  readonly onClear: () => void;
}

/**
 * Línea de chips bajo la barra (UI-MDM-001 §5.2): lo aplicado en «Opciones de búsqueda» (puerto e institución) como chips que se
 * quitan, el estado como chip de acceso directo y «Quitar filtros». Lo aplicado vive en la dirección.
 */
function FilterLine({ search, port, institution, onChange, onClear }: FilterLineProps) {
  const portText = port === null ? null : portLabel(port);
  const institutionText = institution === null ? null : institution.code === '' ? '…' : institutionLabel(institution);
  return (
    <>
      {portText !== null && <InputChip icon="anchor" label={T.portChip(portText)} removeLabel={T.removePort(portText)} onRemove={() => onChange({ unLocode: null })} />}
      {institutionText !== null && (
        <InputChip icon="account_tree" label={T.institutionChip(institutionText)} removeLabel={T.removeInstitution(institutionText)} onRemove={() => onChange({ institutionPartyId: null })} />
      )}
      <ChoiceChip label={T.status} options={statusOptions()} value={search.status} anyText={T.statusAny} onChange={(value) => onChange({ status: value === 'active' || value === 'inactive' ? value : null })} />
      {hasPortInstitutionFilters(search) && (
        <Button onClick={onClear} className="h-8">
          {T.clear}
        </Button>
      )}
    </>
  );
}

function Dialog({ dialog, cache, onClose, onShow }: { readonly dialog: OpenDialog; readonly cache: PortInstitutionCache; readonly onClose: () => void; readonly onShow: (code: string) => void }) {
  switch (dialog.kind) {
    case 'create':
      return <NewPortInstitutionSheet cache={cache} onClose={onClose} onShow={onShow} />;
    case 'upload':
      return <PortInstitutionImportSheet cache={cache} onClose={onClose} />;
    case 'edit':
      return <EditPortInstitutionSheet item={dialog.item} cache={cache} onClose={onClose} />;
    case 'view':
      return (
        <PortInstitutionDetailsSheet item={dialog.item} onClose={onClose}>
          <RowWarnings item={dialog.item} />
        </PortInstitutionDetailsSheet>
      );
    case 'toggle':
      return <TogglePortInstitutionDialog item={dialog.item} action={dialog.action} cache={cache} onClose={onClose} />;
  }
}

/** La institución del filtro aplicado: la elegida en esta visita o, si llegó por la dirección, su ficha (P-03). */
function useAppliedInstitution(partyId: string | null, remembered: PickedInstitution | null): PickedInstitution | null {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const known = remembered !== null && remembered.partyId === partyId ? remembered : null;
  const party = useQuery({ ...mdmQueries.party(gateway, role, partyId ?? ''), enabled: partyId !== null && known === null });
  if (partyId === null) return null;
  if (known !== null) return known;
  return party.data === undefined ? null : { partyId, code: party.data.code, name: party.data.tradeName ?? party.data.legalName };
}

/**
 * «Puertos e instituciones» (PROP-MDM-008 §6, grupo Ubicaciones; `logistics.read`): qué institución portuaria opera cada
 * puerto. Abre vacía y solo consulta con un filtro (ADR-0283, skill `listados-vacios-y-rango-fechas-unilog`); con
 * `logistics.maintain`, alta, edición, desactivación, reactivación y carga masiva. El servidor decide igualmente (`403`).
 */
export function PortInstitutionsPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const session = useMdmSession();
  const gateway = useMdmGateway();
  const size = useWindowSizeClass();
  const cache = usePortInstitutionCache();
  const [searchParams, setSearchParams] = useSearchParams();
  const search = parsePortInstitutionSearch(searchParams);
  const [portName, setPortName] = useState<{ readonly unLocode: string; readonly name: string } | null>(null);
  const [rememberedInstitution, setRememberedInstitution] = useState<PickedInstitution | null>(null);
  const institution = useAppliedInstitution(search.institutionPartyId, rememberedInstitution);
  const appliedPort: PickedPort | null = search.unLocode === null ? null : { placeId: '', unLocode: search.unLocode, name: portName !== null && portName.unLocode === search.unLocode ? portName.name : '' };
  const panel = useAdvancedSearch();
  const optionsApplied = portInstitutionOptionsCount(search);
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const canMaintain = session.can('logistics.maintain');
  const result = useInfiniteQuery({ ...portInstitutionQueries.search(gateway, session.role, search), enabled: portInstitutionSearchIssue(search) === null });
  const host = useDialogHost<OpenDialog>(fallback, result.dataUpdatedAt);

  const change = (next: Partial<PortInstitutionSearch>): void => setSearchParams(portInstitutionSearchToParams({ ...search, ...next }));
  const clear = (): void => {
    setSearchParams(portInstitutionSearchToParams(EMPTY_PORT_INSTITUTION_SEARCH));
    heading.current?.focus();
  };
  /** Tras crear o reactivar: la lista busca esa asociación, sin más filtros. */
  const show = (code: string): void => {
    setSearchParams(portInstitutionSearchToParams({ ...EMPTY_PORT_INSTITUTION_SEARCH, text: code }));
  };
  const onCommand: OnCommand = (command, item) => {
    const returnFocus: FocusTarget = () => document.querySelector<HTMLElement>(menuSelector(item.code));
    host.open(command === 'edit' ? { kind: 'edit', item } : { kind: 'toggle', item, action: command }, returnFocus);
  };
  // El código abre la hoja de la fila: la de edición para quien mantiene el catálogo y, para quien solo consulta, la de
  // detalles. Al cerrar, el foco vuelve al código.
  const onOpen: OnOpen = (item) => {
    const returnFocus: FocusTarget = () => document.querySelector<HTMLElement>(codeSelector(item.code));
    host.open(canMaintain ? { kind: 'edit', item } : { kind: 'view', item }, returnFocus);
  };
  const openFrom = (dialog: OpenDialog) => (event: { readonly currentTarget: HTMLElement }) => {
    const trigger = event.currentTarget;
    host.open(dialog, () => (trigger.isConnected ? trigger : null));
  };

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02).
    <ListPage
      header={
        <PageHeader
          title={T.title}
          help={MDM_PAGE_HELP.portInstitutions}
          titleRef={heading}
          actions={
            canMaintain ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outlined" onClick={openFrom({ kind: 'upload' })}>
                  {T.bulkUpload}
                </Button>
                <Button variant="tonal" onClick={openFrom({ kind: 'create' })}>
                  {T.newAssociation}
                </Button>
              </div>
            ) : undefined
          }
        />
      }
      search={
        <ListSearchBar
          label={T.text}
          value={search.text ?? ''}
          maxLength={100}
          recentKey="mdm.recientes.puertos-instituciones"
          validate={(text) => (searchTextIssue(text) === null ? null : T.textTooShort)}
          onSearch={(text) => change({ text: text === '' ? null : normalizePortInstitutionSearch(text) })}
          options={{ label: T.searchOptionsApplied(optionsApplied), applied: optionsApplied, expanded: panel.open, onOpen: panel.show }}
        />
      }
      filters={<FilterLine search={search} port={appliedPort} institution={institution} onChange={change} onClear={clear} />}
    >
      <Results search={search} result={result} size={size} onCommand={canMaintain ? onCommand : null} onOpen={onOpen} onClear={clear} />
      {host.dialog !== null && <Dialog dialog={host.dialog} cache={cache} onClose={host.close} onShow={show} />}
      <PortInstitutionSearchDialog
        key={panel.key}
        open={panel.open}
        onClose={panel.hide}
        compact={size === 'compact'}
        search={search}
        port={appliedPort}
        institution={institution}
        onApply={(next, port, picked) => {
          if (port !== null) setPortName({ unLocode: port.unLocode, name: port.name });
          setRememberedInstitution(picked);
          setSearchParams(portInstitutionSearchToParams(next));
          panel.hide();
        }}
      />
    </ListPage>
  );
}
