import type { PartySummary, TradeLocationSummary } from '@mdm/contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { portInstitutionQueries } from '../../../application/port-institution-queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import type { PickedInstitution, PickedPort } from '../../../domain/port-institution-form.ts';
import { AsyncCombobox, type ComboboxResults } from '../../common/AsyncCombobox.tsx';
import { PICKER_TEXTS as T } from './texts.ts';

/** Espera tras la última tecla, para no lanzar una búsqueda por letra. */
const DEBOUNCE_MS = 250;
/** TL-01 acota desde 3 caracteres de UN/LOCODE o nombre (API-MDM-003 0.6.0). */
const PORT_MIN_CHARS = 3;
/** El buscador de organizaciones, como «Otra organización» de D-MDM-06. */
const INSTITUTION_MIN_CHARS = 2;

function useDebounced(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

/** «PECLL · Puerto del Callao»; sin nombre conocido (un filtro de la dirección), solo el UN/LOCODE. */
export function portLabel(port: Pick<PickedPort, 'unLocode' | 'name'>): string {
  return port.name === '' ? port.unLocode : `${port.unLocode} · ${port.name}`;
}

/** «DPWORLD · DP World Callao S.R.L.». */
export function institutionLabel(institution: Pick<PickedInstitution, 'code' | 'name'>): string {
  return `${institution.code} · ${institution.name}`;
}

function pickedPortOf(row: TradeLocationSummary): PickedPort | null {
  const unLocode = row.tradeLocation.unLocode;
  return unLocode === null ? null : { placeId: row.id, unLocode, name: row.officialName };
}

function pickedInstitutionOf(party: PartySummary): PickedInstitution {
  return { partyId: party.id, code: party.code, name: party.tradeName ?? party.legalName };
}

/** Resultados del combobox a partir de la consulta: «buscando» mientras se escribe, error con reintento o las opciones. */
function resultsOf<T>(state: { readonly searching: boolean; readonly typing: boolean; readonly enough: boolean }, query: { readonly isPending: boolean; readonly isError: boolean; readonly data: readonly T[] | undefined }, option: (item: T) => { readonly id: string; readonly label: string } | null): ComboboxResults {
  if (!state.searching) return { kind: state.typing && state.enough ? 'loading' : 'idle' };
  if (state.typing || query.isPending) return { kind: 'loading' };
  if (query.isError || query.data === undefined) return { kind: 'error' };
  return { kind: 'ready', options: query.data.flatMap((item) => option(item) ?? []) };
}

interface PickerProps<P> {
  readonly fieldId: string;
  readonly picked: P | null;
  readonly onPick: (picked: P | null) => void;
  readonly error?: string | undefined;
  readonly required?: boolean;
  readonly readOnly?: boolean;
  /** Texto con el que abre el campo cuando no hay elección cargada (p. ej. el UN/LOCODE de la dirección). */
  readonly initialText?: string;
  readonly help?: string;
  readonly initialFocus?: boolean;
  /**
   * Texto controlado desde fuera (los filtros de la lista, que lo derivan de la dirección); sin él, el campo lleva el suyo.
   * Con texto controlado, escribir no descarta la elección: lo decide quien lo controla.
   */
  readonly text?: string;
  readonly onTextChange?: (text: string) => void;
}

/** Texto propio del campo o el controlado desde fuera. */
function useFieldText(initial: string, controlled: { readonly text?: string | undefined; readonly onTextChange?: ((text: string) => void) | undefined }): readonly [string, (text: string) => void, boolean] {
  const [own, setOwn] = useState(initial);
  if (controlled.text !== undefined && controlled.onTextChange !== undefined) return [controlled.text, controlled.onTextChange, true];
  return [own, setOwn, false];
}

/**
 * Puerto (PROP-MDM-008 §6): TL-01 con función portuaria, por UN/LOCODE o nombre, sin lugares propios. En el alta solo los
 * activos (un puerto inactivo no se asocia, INV-PI-02); en el filtro de la lista, también los inactivos. Escribir después de
 * elegir descarta la elección.
 */
export function SeaportPicker({ fieldId, picked, onPick, error, required = false, readOnly = false, initialText, help = T.portHelp, initialFocus = false, includeInactive, ...controlled }: PickerProps<PickedPort> & { readonly includeInactive: boolean }) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const [text, setText, isControlled] = useFieldText(picked === null ? (initialText ?? '') : portLabel(picked), controlled);
  const settled = useDebounced(text.trim());
  const searching = picked === null && settled.length >= PORT_MIN_CHARS;
  const query = useQuery({ ...portInstitutionQueries.seaports(gateway, role, settled, includeInactive), enabled: searching });
  const typing = picked === null && text.trim() !== settled;
  const results = resultsOf({ searching, typing, enough: text.trim().length >= PORT_MIN_CHARS }, query, (row) => {
    const port = pickedPortOf(row);
    return port === null ? null : { id: port.placeId, label: row.status === 'Active' ? portLabel(port) : `${portLabel(port)} (inactivo)` };
  });
  return (
    <AsyncCombobox
      label={T.port}
      fieldId={fieldId}
      required={required}
      help={help}
      error={error}
      text={text}
      onTextChange={(next) => {
        setText(next);
        if (picked !== null && !isControlled) onPick(null);
      }}
      results={results}
      onSelect={(option) => {
        const row = query.data?.find((item) => item.id === option.id);
        const port = row === undefined ? null : pickedPortOf(row);
        if (port === null) return;
        if (!isControlled) setText(portLabel(port));
        onPick(port);
      }}
      onRetry={() => void query.refetch()}
      emptyText={T.portNone}
      countText={T.portCount}
      readOnly={readOnly}
      initialFocus={initialFocus}
    />
  );
}

/**
 * Institución (PROP-MDM-008 §6): P-01 con `roleTypeCode=PORT_INSTITUTION` y estado activo, así que una organización con el
 * rol terminado o suspendida no se ofrece. Se busca por código, nombres o RUC, nunca escribiendo su id.
 */
export function InstitutionPicker({ fieldId, picked, onPick, error, required = false, readOnly = false, initialText, help = T.institutionHelp, initialFocus = false, ...controlled }: PickerProps<PickedInstitution>) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const [text, setText, isControlled] = useFieldText(picked === null ? (initialText ?? '') : institutionLabel(picked), controlled);
  const settled = useDebounced(text.trim());
  const searching = picked === null && settled.length >= INSTITUTION_MIN_CHARS;
  const query = useQuery({ ...portInstitutionQueries.institutions(gateway, role, settled), enabled: searching });
  const typing = picked === null && text.trim() !== settled;
  const results = resultsOf({ searching, typing, enough: text.trim().length >= INSTITUTION_MIN_CHARS }, query, (party) => ({ id: party.id, label: institutionLabel(pickedInstitutionOf(party)) }));
  return (
    <AsyncCombobox
      label={T.institution}
      fieldId={fieldId}
      required={required}
      help={help}
      error={error}
      text={text}
      onTextChange={(next) => {
        setText(next);
        if (picked !== null && !isControlled) onPick(null);
      }}
      results={results}
      onSelect={(option) => {
        const party = query.data?.find((item) => item.id === option.id);
        if (party === undefined) return;
        const institution = pickedInstitutionOf(party);
        if (!isControlled) setText(institutionLabel(institution));
        onPick(institution);
      }}
      onRetry={() => void query.refetch()}
      emptyText={T.institutionNone}
      countText={T.institutionCount}
      readOnly={readOnly}
      initialFocus={initialFocus}
    />
  );
}
