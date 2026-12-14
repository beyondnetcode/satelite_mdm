import type { PartySummary } from '@mdm/contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { vesselProductQueries } from '../../../application/vessel-product-queries.ts';
import type { PickedShippingLine } from '../../../domain/vessel-product-form.ts';
import { AsyncCombobox, type ComboboxResults } from '../../common/AsyncCombobox.tsx';
import { SHIPPING_LINE_PICKER_TEXTS as T } from './texts.ts';

/** Espera tras la última tecla, para no lanzar una búsqueda por letra. */
const DEBOUNCE_MS = 250;
/** El buscador de organizaciones, como «Otra organización» de D-MDM-06. */
const MIN_CHARS = 2;

function useDebounced(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

/** «NAVIERA-PACIFICO · Naviera del Pacífico S.A.»; sin nombre conocido, solo el código. */
export function shippingLineLabel(line: Pick<PickedShippingLine, 'code' | 'name'>): string {
  return line.name === '' ? line.code : `${line.code} · ${line.name}`;
}

function pickedOf(party: PartySummary): PickedShippingLine {
  return { partyId: party.id, code: party.code, name: party.tradeName ?? party.legalName };
}

interface Props {
  readonly fieldId: string;
  readonly picked: PickedShippingLine | null;
  readonly onPick: (picked: PickedShippingLine | null) => void;
  readonly error?: string | undefined;
  readonly required?: boolean;
  readonly readOnly?: boolean;
  readonly initialFocus?: boolean;
}

/**
 * Naviera (PROP-MDM-009 §9.1, INV-VS-03): P-01 con `roleTypeCode=SHIPPING_LINE`, organizaciones activas, así que una con el rol
 * terminado o suspendida no se ofrece. Se busca por código, nombres o RUC, nunca escribiendo su id. Escribir después de elegir
 * descarta la elección.
 */
export function ShippingLinePicker({ fieldId, picked, onPick, error, required = false, readOnly = false, initialFocus = false }: Props) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const [text, setText] = useState(picked === null ? '' : shippingLineLabel(picked));
  const shown = picked !== null && text === '' ? shippingLineLabel(picked) : text;
  const settled = useDebounced(text.trim());
  const searching = picked === null && settled.length >= MIN_CHARS;
  const query = useQuery({ ...vesselProductQueries.shippingLines(gateway, role, settled), enabled: searching });
  const typing = picked === null && text.trim() !== settled;
  const results = resultsOf({ searching, typing, enough: text.trim().length >= MIN_CHARS }, query);
  return (
    <AsyncCombobox
      label={T.label}
      fieldId={fieldId}
      required={required}
      help={T.help}
      error={error}
      text={shown}
      onTextChange={(next) => {
        setText(next);
        if (picked !== null) onPick(null);
      }}
      results={results}
      onSelect={(option) => {
        const party = query.data?.find((item) => item.id === option.id);
        if (party === undefined) return;
        const line = pickedOf(party);
        setText(shippingLineLabel(line));
        onPick(line);
      }}
      onRetry={() => void query.refetch()}
      emptyText={T.none}
      countText={T.count}
      readOnly={readOnly}
      initialFocus={initialFocus}
    />
  );
}

function resultsOf(
  state: { readonly searching: boolean; readonly typing: boolean; readonly enough: boolean },
  query: { readonly isPending: boolean; readonly isError: boolean; readonly data: readonly PartySummary[] | undefined },
): ComboboxResults {
  if (!state.searching) return { kind: state.typing && state.enough ? 'loading' : 'idle' };
  if (state.typing || query.isPending) return { kind: 'loading' };
  if (query.isError || query.data === undefined) return { kind: 'error' };
  return { kind: 'ready', options: query.data.map((party) => ({ id: party.id, label: shippingLineLabel(pickedOf(party)) })) };
}

/** La naviera del filtro aplicado: la elegida en esta visita o, si llegó por la dirección, su ficha (P-03). */
export function useAppliedShippingLine(partyId: string | null, remembered: PickedShippingLine | null): PickedShippingLine | null {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const known = remembered !== null && remembered.partyId === partyId ? remembered : null;
  const party = useQuery({ ...mdmQueries.party(gateway, role, partyId ?? ''), enabled: partyId !== null && known === null });
  if (partyId === null) return null;
  if (known !== null) return known;
  return party.data === undefined ? { partyId, code: '', name: '' } : { partyId, code: party.data.code, name: party.data.tradeName ?? party.data.legalName };
}
