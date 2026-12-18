import { MdmAccessOverrideContext, MdmTestDataContext } from '@mdm/app/testing';
import type { SuiteSession } from '@suite/contracts';
import { Button, Icon, IconButton, ModalDialog, joinClasses, useWindowSizeClass } from '@suite/ui';
import { useCallback, useId, useMemo, useState, type ReactNode } from 'react';
import { MdmHost } from '../app/MdmHost.tsx';
import { useSession } from '../session/SessionContext.tsx';
import type { DemoPerson } from './access-data.ts';
import { accessFor, entryOf, opensMdm, type MdmEntry } from './access-model.ts';
import { useTenantUms } from './tenant-ums-feed.ts';
import { AccessPanel } from './AccessPanel.tsx';
import { demoStore } from './demo-store.ts';
import {
  PROTOTYPE_SYSTEM,
  branchFilterOf,
  prototypePersonOf,
  prototypeSession,
  readSettings,
  writeSettings,
  type PrototypeChoice,
  type PrototypeSettings,
} from './prototype-session.ts';
import { ACCESS_TEXTS as T } from './texts.ts';

/**
 * Rol de MDM con el que se monta la entrada: el que el simulador deja escribir. Lo que cada pantalla OFRECE lo decide el acceso
 * simulado (roles del UMS del tenant o predeterminado → funciones → acciones), no este rol.
 */
const ENTRY_ROLE = 'RESPONSABLE_MDM';

/** Los ajustes del panel (UMS contratado, panel abierto), guardados en la pestaña. */
function usePrototypeSettings(): readonly [PrototypeSettings, (patch: Partial<PrototypeSettings>) => void] {
  const [settings, setSettings] = useState(() => readSettings(globalThis.sessionStorage));
  const update = useCallback(
    (patch: Partial<PrototypeSettings>) => {
      const next = { ...settings, ...patch };
      writeSettings(globalThis.sessionStorage, next);
      setSettings(next);
    },
    [settings],
  );
  return [settings, update];
}

/** Lo que ve quien no entra a MDM: sin MDM en el nivel base (Diego), MDM suspendido al dejar UMS o el UMS del tenant caído. */
function NoMdmAccess({ person, entry, onOpen }: { readonly person: DemoPerson; readonly entry: Exclude<MdmEntry, { kind: 'open' | 'roles' }>; readonly onOpen: (() => void) | null }) {
  return (
    <main className="m-4 flex min-h-[calc(100dvh-2rem)] items-center justify-center rounded-xl bg-surface p-6">
      <div className="flex max-w-lg flex-col items-start gap-4">
        <Icon name="lock" className="size-10 text-on-surface-variant" />
        <h1 className="text-headline-small">{T.noAccessTitle(person.fullName)}</h1>
        <p className="text-body-large text-on-surface-variant">{T.noAccessBody[entry.kind]}</p>
        <p className="text-body-medium">{T.noAccessExit}</p>
        {onOpen !== null && (
          <Button variant="tonal" icon="tune" onClick={onOpen}>
            {T.trigger}
          </Button>
        )}
      </div>
    </main>
  );
}

/**
 * Panel lateral acoplado (ventana `medium` o mayor), al estilo del panel lateral de Google Drive: una tira de iconos a la derecha
 * y, abierto, la hoja del panel a su izquierda. MDM sigue visible y usable al lado, y cambia en vivo con cada elección.
 */
function DockedPanel({ open, onToggle, titleId, children }: { readonly open: boolean; readonly onToggle: (open: boolean) => void; readonly titleId: string; readonly children: ReactNode }) {
  return (
    <div className="sticky top-0 flex h-dvh shrink-0 gap-1 pt-16 pr-1 pb-4">
      {open && (
        // `relative`: el panel es el bloque contenedor de lo que se posiciona dentro (los `sr-only`), que si no escaparía de su desplazamiento.
        <aside aria-labelledby={titleId} className="relative w-90 overflow-y-auto rounded-xl bg-surface">
          {children}
        </aside>
      )}
      <div className="flex w-12 flex-col items-center pt-2">
        <IconButton
          aria-label={T.panelTitle}
          aria-pressed={open}
          onClick={() => onToggle(!open)}
          className={joinClasses(open && 'bg-secondary-container text-on-secondary-container')}
        >
          <Icon name="tune" />
        </IconButton>
      </div>
    </div>
  );
}

/** En `compact`: un botón flotante abre el panel a pantalla completa. */
function CompactPanel({ open, onToggle, children }: { readonly open: boolean; readonly onToggle: (open: boolean) => void; readonly children: ReactNode }) {
  return (
    <>
      {!open && (
        <Button variant="tonal" icon="tune" floating className="fixed bottom-4 left-4 z-30 shadow-level-2" onClick={() => onToggle(true)}>
          {T.trigger}
        </Button>
      )}
      <ModalDialog open={open} onClose={() => onToggle(false)} variant="full-screen" title={T.panelTitle}>
        {children}
      </ModalDialog>
    </>
  );
}

/**
 * ANFITRIÓN DEL PROTOTIPO «niveles de acceso» (AA-SSM-004 v1.0.0). Solo en modo simulado y en un chunk perezoso: ningún build de
 * producción lo incluye. Monta MDM como siempre (`MdmHost`) con tres añadidos: el acceso simulado (contratación de UMS → consulta al
 * UMS del tenant → suma de roles en la sede del filtro → acciones de las pantallas), el almacén del tenant DEMO y el panel «Mi acceso
 * en MDM (simulado)».
 */
export default function AccessPrototypeHost({ session, search }: { readonly session: SuiteSession; readonly search: string }) {
  const { openSession, signOut } = useSession();
  const [settings, update] = usePrototypeSettings();
  const compact = useWindowSizeClass() === 'compact';
  const titleId = useId();
  const person = prototypePersonOf(session);
  const branchId = branchFilterOf(session);
  // Con la consola de UMS de SSM conectada, la contratación de UMS es la que decidió SSM; sin ella, el interruptor del panel.
  const ums = useTenantUms();
  const umsContracted = ums.umsContracted ?? settings.umsContracted;
  const { umsDown } = settings;
  const entry = useMemo<MdmEntry>(() => (person === undefined ? { kind: 'noLaunch' } : entryOf(person, { umsContracted, umsDown, ums })), [person, umsContracted, umsDown, ums]);
  const access = useMemo(() => (opensMdm(entry) ? accessFor(entry, branchId, ums.roles) : null), [entry, branchId, ums]);
  const [testData] = useState(() => ({ store: demoStore() }));
  if (person === undefined) return null;
  const setOpen = (panelOpen: boolean) => update({ panelOpen });
  const choose = (choice: PrototypeChoice) => openSession(prototypeSession(choice));
  const panel = (
    <AccessPanel
      person={person}
      entry={entry}
      branchId={branchId}
      settings={{ ...settings, umsContracted }}
      ums={ums}
      onChoose={choose}
      onSettings={update}
      onClose={() => setOpen(false)}
      onSignOut={signOut}
      titleId={titleId}
      heading={!compact}
    />
  );
  return (
    <MdmTestDataContext value={testData}>
      <MdmAccessOverrideContext value={access}>
        <div className="flex min-h-dvh bg-surface-container">
          <div className="min-w-0 flex-1">
            {opensMdm(entry) ? (
              // `key`: MDM vuelve a montarse cuando cambian los roles que aplica, igual que al cambiar de sede.
              <MdmHost key={`${entry.kind}|${String(umsContracted)}|${ums.publishedAt ?? 'seed'}`} session={session} search={search} system={PROTOTYPE_SYSTEM} entryRole={ENTRY_ROLE} />
            ) : (
              <NoMdmAccess person={person} entry={entry} onOpen={settings.panelOpen ? null : () => setOpen(true)} />
            )}
          </div>
          {!compact && (
            <DockedPanel open={settings.panelOpen} onToggle={setOpen} titleId={titleId}>
              {panel}
            </DockedPanel>
          )}
        </div>
        {compact && (
          <CompactPanel open={settings.panelOpen} onToggle={setOpen}>
            {panel}
          </CompactPanel>
        )}
      </MdmAccessOverrideContext>
    </MdmTestDataContext>
  );
}
