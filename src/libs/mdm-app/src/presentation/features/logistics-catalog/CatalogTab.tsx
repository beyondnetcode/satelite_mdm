import type { LogisticsCatalogItem, WriteResult } from '@mdm/contracts';
import { useSnackbar, type DetailsItem } from '@suite/ui';
import type { ReactNode } from 'react';
import type { DoneTexts, ExplainedRejection } from './ToggleCatalogDialog.tsx';
import { attemptWrite } from '../../../application/party-writes.ts';
import type { CatalogToggle } from '../../../domain/logistics-catalog.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { problemSentence } from '../../common/problem-text.ts';
import { CATALOG_FORM_TEXTS as F, TOGGLE_TEXTS } from './catalog-texts.ts';
import { CatalogDetailsSheet, CatalogList, catalogCodeSelector, catalogMenuSelector, type CatalogColumn, type CatalogFilterState, type CatalogKind, type CatalogListTexts, type RowCommand } from './CatalogList.tsx';
import { ToggleCatalogDialog } from './ToggleCatalogDialog.tsx';
import { ValidateSeededDialog } from './ValidateSeededDialog.tsx';

type OpenDialog<T> =
  | { readonly kind: 'create' }
  | { readonly kind: 'edit'; readonly item: T }
  | { readonly kind: 'view'; readonly item: T }
  | { readonly kind: 'toggle'; readonly item: T; readonly action: CatalogToggle }
  | { readonly kind: 'validate'; readonly items: readonly T[] };

/** La consulta del catálogo tal como la pinta la pestaña (estado de servidor de React Query). */
export interface CatalogQuery<T> {
  readonly data: readonly T[] | undefined;
  readonly isFetching: boolean;
  readonly error: unknown;
  readonly refetch: () => void;
  readonly updatedAt: number;
}

/** Escrituras de estado del catálogo, con su identificador de operación para el registro de errores. */
export interface CatalogStateWrites<T> {
  /** `CT-05`, `CZ-05`…: activar (y validar un sembrado). */
  readonly activateId: string;
  /** `CT-06`, `CZ-06`…: desactivar. */
  readonly deactivateId: string;
  readonly activate: (code: string, version: number) => Promise<WriteResult>;
  /** `reason` solo llega donde el diálogo lo pide (`deactivateReason`); en el resto, `null`. */
  readonly deactivate: (code: string, version: number, reason: string | null) => Promise<WriteResult>;
  /** Vuelve a leer el registro («Recargar y revisar», «Activar ahora»). */
  readonly reload: (code: string) => Promise<T | null>;
}

/** Líneas propias del catálogo en D-CEX-04 y D-CEX-07 (§6.3). */
export interface ToggleLines {
  readonly deactivateLine: string;
  readonly firstActivationLine?: string;
  readonly deactivateWarning?: string | null;
}

/** Lo que recibe el formulario de alta o corrección del catálogo. */
export interface CatalogFormProps<T> {
  /** `null`: alta. */
  readonly item: T | null;
  /** Nombre de cada código del catálogo cargado (activos e inactivos): el código no se reutiliza. */
  readonly takenCodes: ReadonlyMap<string, string>;
  /** Tras el alta, con el código creado: la pestaña ofrece «Activar ahora» (RC-11). */
  readonly onCreated: (code: string) => void;
  readonly onClose: () => void;
  /** `logistics.approve`: encender «Activo» en un sembrado pendiente es validarlo (D-1062). */
  readonly canValidate: boolean;
}

interface Props<T extends LogisticsCatalogItem> {
  readonly kind: CatalogKind;
  readonly query: CatalogQuery<T>;
  readonly texts: CatalogListTexts;
  readonly columns: ReadonlyArray<CatalogColumn<T>>;
  readonly writes: CatalogStateWrites<T>;
  readonly canMaintain: boolean;
  readonly canValidate: boolean;
  readonly today: string;
  readonly afterWrite: () => Promise<void>;
  /** Encabezado de la pestaña: recibe el foco si el disparador de un diálogo ya no existe. */
  readonly fallback: FocusTarget;
  readonly filter?: { readonly value: CatalogFilterState; readonly onChange: (next: CatalogFilterState) => void };
  readonly notFoundSubject: 'el tipo de contenedor' | 'el tamaño de contenedor' | 'la tecnología de contenedor' | 'el tipo de producto' | 'el tipo de embarque' | 'la categoría IMO' | 'el IMO';
  /** Aviso del alta (§6.4): «{Elemento} creado.». */
  readonly createdText: (code: string) => string;
  readonly toggleLines: (item: T) => ToggleLines;
  readonly renderForm: (props: CatalogFormProps<T>) => ReactNode;
  /** `false`: el catálogo no tiene alta a mano (las categorías IMO, §3.7); por omisión, `true`. */
  readonly creatable?: boolean;
  /** Filtro previo de la lista y su chip (p. ej. la categoría de los IMO). */
  readonly preFilter?: { readonly accepts: (item: T) => boolean; readonly chip: ReactNode } | undefined;
  /** Explica un `409` concreto de activar o desactivar con lo que la pantalla tiene cargado. */
  readonly explain?: (item: T) => (error: unknown) => ExplainedRejection | null;
  /** Celda de estado propia del catálogo. */
  readonly statusCell?: (item: T) => ReactNode;
  /** Datos del formulario que la fila no muestra, para la hoja de detalles de quien solo consulta. */
  readonly extraDetails?: (item: T) => readonly DetailsItem[];
  /** Pide el motivo opcional al desactivar (DG-05, DD-06). */
  readonly deactivateReason?: { readonly label: string; readonly help: string };
  /** Avisos de éxito propios (en femenino, para «la categoría»). */
  readonly doneTexts?: DoneTexts;
  /** Cuerpo propio de «Validar y activar» (D-CEX-08). */
  readonly validateBody?: string;
}

/**
 * Pestaña de un catálogo pequeño de contenedor (UX-MDM-005 P-CEX-03, US-CEX-006 a 013 y 027; RC-01 a RC-11): la lista
 * con sus filtros locales, el formulario de alta o corrección, «Activar» (D-CEX-04), «Desactivar» con «Deshacer»
 * (D-CEX-07), «Reactivar» y «Validar y activar» lo sembrado (D-CEX-08), que se ofrece solo a quien valida. Un diálogo a
 * la vez; al cerrarlo, el foco vuelve al menú de la fila o, si la fila ya no está, al encabezado de la pestaña.
 */
export function CatalogTab<T extends LogisticsCatalogItem>(props: Props<T>) {
  const { kind, query, texts, columns, writes, canMaintain, canValidate, today, afterWrite, fallback, filter, notFoundSubject, createdText, toggleLines, renderForm, creatable = true, preFilter, explain, statusCell, extraDetails, deactivateReason, validateBody, doneTexts = TOGGLE_TEXTS } = props;
  const snackbar = useSnackbar();
  const host = useDialogHost<OpenDialog<T>>(fallback, query.updatedAt);
  const all = query.data;

  const returnTo = (code: string): FocusTarget => () => document.querySelector<HTMLElement>(catalogMenuSelector(kind, code));

  const onCommand = canMaintain
    ? (command: RowCommand, item: T) => host.open(command === 'edit' ? { kind: 'edit', item } : { kind: 'toggle', item, action: command }, returnTo(item.code))
    : null;

  // El código abre la hoja de la fila: la de edición para quien mantiene el catálogo y, para quien solo consulta, la de
  // detalles. Al cerrar, el foco vuelve al código.
  const onOpen = (item: T): void => host.open(canMaintain ? { kind: 'edit', item } : { kind: 'view', item }, () => document.querySelector<HTMLElement>(catalogCodeSelector(kind, item.code)));

  // RC-11: el aviso del alta ofrece «Activar ahora», que abre la confirmación con el registro recién leído.
  function onCreated(code: string): void {
    snackbar.show({
      text: createdText(code),
      action: {
        label: F.activateNow,
        onPress: () => {
          void writes.reload(code).then((fresh) => {
            if (fresh !== null && fresh.status !== 'Active') host.open({ kind: 'toggle', item: fresh, action: 'activate' }, returnTo(code));
          });
        },
      },
    });
  }

  // US-CEX-013: tras desactivar, «Deshacer» reactiva con la versión nueva.
  function onDeactivated(item: T, result: WriteResult): void {
    snackbar.show({
      text: doneTexts.deactivated(item.name),
      action: {
        label: TOGGLE_TEXTS.undo,
        onPress: () => {
          void attemptWrite(() => writes.activate(item.code, result.version)).then(async (outcome) => {
            await afterWrite();
            snackbar.show({ text: outcome.kind === 'saved' ? doneTexts.reactivated(item.code) : outcome.kind === 'conflict' ? TOGGLE_TEXTS.toggleConflict : problemSentence(outcome.error) });
          });
        },
      },
    });
  }

  /** El diálogo abierto. Es una función, no un componente: un componente anidado se volvería a montar. */
  function dialogOf(dialog: OpenDialog<T>) {
    switch (dialog.kind) {
      case 'create':
      case 'edit':
        return renderForm({
          item: dialog.kind === 'edit' ? dialog.item : null,
          takenCodes: new Map((all ?? []).map((item) => [item.code, item.name])),
          onCreated,
          onClose: host.close,
          canValidate,
        });
      case 'view':
        return <CatalogDetailsSheet item={dialog.item} texts={texts} today={today} columns={columns} statusCell={statusCell} extra={extraDetails?.(dialog.item)} onClose={host.close} />;
      case 'toggle': {
        const { item, action } = dialog;
        const lines = toggleLines(item);
        return (
          <ToggleCatalogDialog
            item={item}
            action={action}
            operation={action === 'deactivate' ? writes.deactivateId : writes.activateId}
            perform={(version, reason) => (action === 'deactivate' ? writes.deactivate(item.code, version, reason) : writes.activate(item.code, version))}
            read={() => writes.reload(item.code)}
            afterWrite={afterWrite}
            deactivateLine={lines.deactivateLine}
            {...(lines.firstActivationLine === undefined ? {} : { firstActivationLine: lines.firstActivationLine })}
            {...(lines.deactivateWarning === undefined ? {} : { deactivateWarning: lines.deactivateWarning })}
            notFoundSubject={notFoundSubject}
            {...(explain === undefined ? {} : { explain: explain(item) })}
            {...(deactivateReason === undefined ? {} : { reason: deactivateReason })}
            doneTexts={doneTexts}
            onDeactivated={(result) => onDeactivated(item, result)}
            onClose={host.close}
          />
        );
      }
      case 'validate':
        return (
          <ValidateSeededDialog
            items={dialog.items}
            operation={writes.activateId}
            activate={(item) => writes.activate(item.code, item.version)}
            afterWrite={afterWrite}
            {...(validateBody === undefined ? {} : { body: validateBody })}
            onClose={host.close}
          />
        );
    }
  }

  return (
    <>
      <CatalogList
        kind={kind}
        items={all}
        isFetching={query.isFetching}
        error={query.error}
        onRetry={query.refetch}
        today={today}
        texts={texts}
        columns={columns}
        preFilter={preFilter}
        statusCell={statusCell}
        onCreate={canMaintain && creatable ? (trigger) => host.open({ kind: 'create' }, () => (trigger.isConnected ? trigger : null)) : null}
        onCommand={onCommand}
        onOpen={onOpen}
        onValidate={canValidate ? (items, trigger) => host.open({ kind: 'validate', items }, () => (trigger.isConnected ? trigger : null)) : null}
        canValidate={canValidate}
        filter={filter}
      />
      {host.dialog !== null && dialogOf(host.dialog)}
    </>
  );
}
