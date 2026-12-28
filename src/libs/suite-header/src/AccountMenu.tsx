import { Icon, ModalDialog, joinClasses, useDisclosure, useSnackbar, useWindowSizeClass } from '@suite/ui';
import { useState, type ReactNode } from 'react';
import { HEADER_TEXTS, sitePickerTexts } from './header-texts.ts';
import { useHeaderTheme } from './HeaderThemeContext.tsx';
import { useLeaveGuard } from './LeaveGuardContext.tsx';
import { SitePickerDialog } from './SitePickerDialog.tsx';
import { SessionSummary } from './session/SessionSummary.tsx';
import { sessionOverview, type SystemSessionGroup } from './session/session-overview.ts';
import { SESSION_TEXTS } from './session/session-texts.ts';
import { useSuiteHeader, type HeaderSession } from './SuiteHeaderContext.tsx';

interface Props {
  /** Lo que aporta el sistema montado (su rol y sede) si la cabecera no tiene «Tu sesión» del anfitrión. */
  readonly children?: ReactNode;
  readonly prototypeTools?: ReactNode;
  /** Sigla del sistema montado: su grupo de «Tu sesión» queda abierto si se pliegan. */
  readonly currentSystem?: string | undefined;
  /** La hoja de `compact` abierta desde fuera (el chip de contexto, §3.4); sin ella, la abre solo el avatar. */
  readonly sheetOpen?: boolean | undefined;
  readonly onSheetOpenChange?: ((open: boolean) => void) | undefined;
}

/** Una acción del menú de cuenta: fila de 48 dp con su icono a la izquierda. */
const ACTION_ROW = 'state-layer flex h-12 w-full cursor-pointer items-center gap-3 px-4 text-left text-label-large text-on-surface';

/** «logout» de Material Symbols (Apache 2.0), decorativo como `Icon`: el texto contiguo da el significado. */
function LogoutIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" className="size-6 shrink-0 text-on-surface-variant">
      <path d="M5 21q-.825 0-1.412-.587T3 19V5q0-.825.588-1.412T5 3h7v2H5v14h7v2H5Zm11-4-1.375-1.45 2.55-2.55H9v-2h8.175l-2.55-2.55L16 7l5 5-5 5Z" />
    </svg>
  );
}

/** Tras cambiar de perfil el sistema se vuelve a montar: el foco va a su título si es enfocable o, si no, al contenido. */
function focusMainHeading(): void {
  const heading = document.querySelector<HTMLElement>('#contenido h1[tabindex]');
  (heading ?? document.getElementById('contenido'))?.focus({ preventScroll: true });
}

interface Change {
  readonly group: SystemSessionGroup;
  readonly pending: boolean;
  readonly failed: boolean;
}

/**
 * El cambio de perfil de un sistema (UX-SIL-001-A2 §3.3). Su diálogo se pinta FUERA del panel de la cuenta: el panel deja
 * inerte el resto de la página, y «¿Salir sin guardar?» del sistema quedaría inerte bajo él.
 */
function useProfileChange(headerSession: HeaderSession | undefined) {
  const [change, setChange] = useState<Change | null>(null);
  const { request } = useLeaveGuard();
  const { show } = useSnackbar();

  const confirm = (profileId: string): void => {
    if (headerSession === undefined || change === null) return;
    const { group } = change;
    if (profileId === group.currentProfileId) {
      setChange(null);
      return;
    }
    const label = group.options.find((option) => option.profileId === profileId)?.label ?? '';
    // Con cambios sin guardar, antes «¿Salir sin guardar?» (CA-16): con «Seguir editando» el diálogo sigue abierto, sin pedir nada.
    request(() => {
      setChange({ group, pending: true, failed: false });
      void headerSession.chooseProfile(group.code, profileId).then((outcome) => {
        if (outcome.type !== 'ok') {
          // El perfil vigente no cambia y el motivo se dice en el diálogo (CA-17); `mfa-required` lo explica además la suite.
          setChange({ group, pending: false, failed: true });
          return;
        }
        setChange(null);
        show({ text: SESSION_TEXTS.switched(group.code, label) });
        requestAnimationFrame(focusMainHeading);
      });
    });
  };

  const dialog =
    change === null ? null : (
      <SitePickerDialog
        isOpen
        onClose={() => setChange(null)}
        systemCode={change.group.code}
        options={change.group.options}
        currentId={change.group.currentProfileId}
        actionLabel={sitePickerTexts(change.group.code).change}
        onConfirm={confirm}
        pending={change.pending}
        failed={change.failed}
      />
    );
  return { open: (group: SystemSessionGroup) => setChange({ group, pending: false, failed: false }), dialog };
}

/**
 * Avatar con las iniciales y menú de cuenta (anexo A1 §3; UX-SIL-001-A2 §3.2): nombre completo y usuario sin acción, el
 * bloque «Tu sesión» (empresa, sede de trabajo y, por sistema, perfil, sedes y unidad) o, si el anfitrión no lo da, lo que
 * aporta el sistema montado (`children`), el grupo «Tema» (§9), las herramientas del prototipo si las hay
 * (`prototypeTools`, R-11) y «Cerrar sesión», siempre al final. «Cambiar contraseña», si el anfitrión la ofrece, va arriba,
 * justo bajo el nombre: las acciones de la cuenta antes que la información (RS-19). Las dos acciones llevan icono. Desde `medium` es un menú anclado
 * (`Escape` cierra y el foco vuelve al avatar); en `compact`, una hoja a pantalla completa titulada «Tu sesión» (§3.4), que
 * también abre el chip de contexto.
 */
export function AccountMenu({ children, prototypeTools, currentSystem, sheetOpen, onSheetOpenChange }: Props) {
  const header = useSuiteHeader();
  const { themeSelector } = useHeaderTheme();
  const { open: menuOpen, toggle, close: closeMenu, pinContainer, pinButton, panelId, onKeyDown } = useDisclosure();
  const compact = useWindowSizeClass() === 'compact';
  const [ownSheet, setOwnSheet] = useState(false);
  const sheet = sheetOpen ?? ownSheet;
  const setSheet = onSheetOpenChange ?? setOwnSheet;
  const { request } = useLeaveGuard();
  const profileChange = useProfileChange(header.session);
  const headerSession = header.session;
  const close = (): void => {
    if (compact) setSheet(false);
    else closeMenu();
  };

  const summary =
    headerSession === undefined ? (
      children
    ) : (
      <SessionSummary
        overview={sessionOverview(headerSession.session, headerSession.systems)}
        currentSystem={currentSystem}
        withTitle={!compact}
        collapseGroups={compact}
        onChangeSite={() => {
          close();
          request(headerSession.openSiteChooser);
        }}
        onChangeProfile={(group) => {
          close();
          profileChange.open(group);
        }}
      />
    );

  const openChangePassword = headerSession?.openChangePassword;

  const content = (
    <>
      <div className="px-4 py-2">
        <p className="text-title-small break-words">{header.user.fullName}</p>
        <p className="text-body-small text-on-surface-variant">{header.user.id}</p>
      </div>
      {openChangePassword !== undefined && (
        <button
          type="button"
          onClick={() => {
            close();
            // Con cambios sin guardar en el sistema montado, antes «¿Salir sin guardar?» (CA-16).
            request(openChangePassword);
          }}
          className={joinClasses(ACTION_ROW, 'border-y border-outline-variant')}
        >
          <Icon name="lock" className="text-on-surface-variant" />
          {HEADER_TEXTS.changePassword}
        </button>
      )}
      {summary}
      <div className="border-t border-outline-variant">{themeSelector}</div>
      {prototypeTools !== undefined && <div className="border-t border-outline-variant">{prototypeTools}</div>}
      <button
        type="button"
        onClick={header.signOut}
        className={joinClasses(ACTION_ROW, 'border-t border-outline-variant')}
      >
        <LogoutIcon />
        {HEADER_TEXTS.signOut}
      </button>
    </>
  );

  const avatar = (
    <span
      aria-hidden="true"
      className="inline-flex size-10 items-center justify-center rounded-full bg-primary-container text-label-large text-on-primary-container"
    >
      {header.user.initials}
    </span>
  );

  if (compact) {
    return (
      <>
        <button
          type="button"
          aria-label={HEADER_TEXTS.account(header.user.fullName)}
          aria-haspopup="dialog"
          onClick={() => setSheet(true)}
          className="state-layer-icon inline-flex size-12 cursor-pointer items-center justify-center rounded-full"
        >
          {avatar}
        </button>
        <ModalDialog variant="full-screen" title={SESSION_TEXTS.title} open={sheet} onClose={() => setSheet(false)}>
          <div className="-mx-6 flex flex-col">{content}</div>
        </ModalDialog>
        {profileChange.dialog}
      </>
    );
  }

  return (
    <>
      <div ref={pinContainer} role="presentation" className="relative" onKeyDown={onKeyDown}>
        <button
          ref={pinButton}
          type="button"
          aria-label={HEADER_TEXTS.account(header.user.fullName)}
          aria-expanded={menuOpen}
          aria-controls={menuOpen ? panelId : undefined}
          onClick={toggle}
          className="state-layer-icon inline-flex size-12 cursor-pointer items-center justify-center rounded-full"
        >
          {avatar}
        </button>
        {menuOpen && (
          <div
            id={panelId}
            className={joinClasses(
              'absolute top-full right-0 z-40 mt-1 flex max-h-dvh w-80 max-w-screen flex-col overflow-y-auto rounded-xs bg-surface-container py-2 shadow-level-2',
              headerSession !== undefined && 'medium:w-90',
            )}
          >
            {content}
          </div>
        )}
      </div>
      {profileChange.dialog}
    </>
  );
}
