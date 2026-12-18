import { ActionMenu, Icon, IconButton, Tooltip, iconButtonStyles, joinClasses, type MenuItem } from '@suite/ui';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { AccountMenu } from '../AccountMenu.tsx';
import { HelpButton } from '../HelpButton.tsx';
import { LanguageButton } from '../LanguageButton.tsx';
import { useLeaveGuard } from '../LeaveGuardContext.tsx';
import { BrandLink } from '../brand/BrandLink.tsx';
import { NotificationsButton } from '../notifications/NotificationsButton.tsx';
import { SessionChip } from '../session/SessionChip.tsx';
import { systemChipText } from '../session/session-overview.ts';
import { useSuiteHeader } from '../SuiteHeaderContext.tsx';
import { useSystemFrame } from './SystemFrameContext.tsx';
import { barContextLine, businessUnitText } from './business-unit.ts';
import { FRAME_TEXTS } from './frame-texts.ts';
import type { SignInDetails, SystemFrameProps, SystemSwitcher } from './system-frame-types.ts';

/* Barra superior del marco (`SystemFrame.tsx`): marca, acceso al portal, datos de ingreso, campana, ayuda y cuenta. */

/** La marca como enlace al portal (S-02): pasa por la salida protegida del sistema, que pide confirmar si hay cambios. */
export function PortalBrandLink({ withText, onNavigate }: { readonly withText: boolean; readonly onNavigate?: () => void }) {
  const navigate = useNavigate();
  const { request } = useLeaveGuard();
  return (
    <BrandLink
      withText={withText}
      onClick={(event) => {
        event.preventDefault();
        onNavigate?.();
        request(() => void navigate('/'));
      }}
    />
  );
}

/** Marca de la barra (anexo A1 §11.6, M-05): isotipo + «Suite» desde `medium`, separador y el sistema. */
function BarBrand({ withText, systemName }: { readonly withText: boolean; readonly systemName: string }) {
  return (
    <>
      <PortalBrandLink withText={withText} />
      {withText && <span aria-hidden="true" className="mx-2 h-6 border-s border-outline-variant" />}
      <span className="text-title-large">{systemName}</span>
    </>
  );
}

/**
 * «Cambiar de sistema» (D-037 de satelite_ssm): el mismo menú que el portal, con «Inicio de la suite» primero y los
 * sistemas de la sesión. El sistema montado aparece, pero no se puede elegir. Salir pasa por la guarda de cambios.
 */
function SystemSwitcherMenu({ switcher, systemName }: { readonly switcher: SystemSwitcher; readonly systemName: string }) {
  const { request } = useLeaveGuard();
  const go = (href: string) => request(() => globalThis.location.assign(href));
  const items: MenuItem[] = [
    { id: 'inicio', label: FRAME_TEXTS.suiteHome, onSelect: () => go(switcher.suiteHome) },
    ...switcher.systems.map((system): MenuItem =>
      system.code === systemName
        ? { id: system.code, label: `${system.code} · ${system.name}`, onSelect: () => undefined, disabled: true, reason: FRAME_TEXTS.currentSystem }
        : { id: system.code, label: `${system.code} · ${system.name}`, onSelect: () => go(system.href) },
    ),
  ];
  return <ActionMenu label={FRAME_TEXTS.switcher} icon="apps" items={items} />;
}

/** El menú completo si el sistema lo da; si no, la forma degradada «Ir al portal» (o nada, sin `portalLink`). */
function SwitcherOrPortal({ systemName, systemSwitcher, portalLink }: { readonly systemName: string; readonly systemSwitcher: SystemSwitcher | undefined; readonly portalLink: boolean }) {
  if (systemSwitcher !== undefined) return <SystemSwitcherMenu switcher={systemSwitcher} systemName={systemName} />;
  return portalLink ? <PortalLink /> : null;
}

/** «Cambiar de sistema» en su forma degradada (anexo A1 §4, D4.5, G-520): un enlace que lleva a S-02. */
function PortalLink() {
  const navigate = useNavigate();
  const { request } = useLeaveGuard();
  return (
    <Tooltip text={FRAME_TEXTS.portal}>
      <Link
        to="/"
        aria-label={FRAME_TEXTS.portal}
        onClick={(event) => {
          event.preventDefault();
          request(() => void navigate('/'));
        }}
        className={iconButtonStyles()}
      >
        <Icon name="apps" />
      </Link>
    </Tooltip>
  );
}

/** Rol, sede y [unidad] como texto desde `medium` (PS-11): el nombre va en el avatar y el sistema junto a la marca. */
function SignInIndicator({ signIn }: { readonly signIn: SignInDetails }) {
  return <span className="hidden max-w-md truncate px-3 text-label-large text-on-surface-variant medium:inline">{barContextLine(signIn)}</span>;
}

/**
 * Rol, [sistema], sede y [unidad] en el menú de cuenta, que ya muestra el nombre. Sin unidad, solo en `compact`, donde no caben
 * en la barra. Con unidad, en todos los tamaños: la línea de la barra se trunca y la unidad, que es lo último, sería lo primero
 * en perderse; el menú la deja siempre legible completa (WCAG 1.4.10, 1.3.1).
 */
function SignInInAccount({ signIn, systemName }: { readonly signIn: SignInDetails; readonly systemName: string }) {
  const withUnit = signIn.businessUnit !== undefined;
  return (
    <dl className={joinClasses('px-4 pb-2 text-body-small text-on-surface-variant', !withUnit && 'medium:hidden')}>
      <div className="flex gap-1">
        <dt>{FRAME_TEXTS.role}</dt>
        <dd>{signIn.roleLabel}</dd>
      </div>
      {withUnit && (
        <div className="flex gap-1">
          <dt>{FRAME_TEXTS.system}</dt>
          <dd>{systemName}</dd>
        </div>
      )}
      <div className="flex gap-1">
        <dt>{signIn.siteLabel ?? FRAME_TEXTS.site}</dt>
        <dd>{signIn.site}</dd>
      </div>
      {signIn.businessUnit !== undefined && (
        <div className="flex gap-1">
          <dt>{FRAME_TEXTS.businessUnit}</dt>
          <dd>{businessUnitText(signIn.businessUnit)}</dd>
        </div>
      )}
    </dl>
  );
}

/** «{Sede} · {Unidad}» del perfil vigente; si el sistema aún no pasa la unidad, solo la sede (no se afirma «todas»). */
function chipText(signIn: SignInDetails): string {
  return signIn.businessUnit === undefined ? signIn.site : systemChipText(signIn.site, businessUnitText(signIn.businessUnit));
}

/** El chip de contexto de `compact` (UX-SIL-001-A2 §3.4): solo si el anfitrión da «Tu sesión», que es lo que abre. */
export function FrameChip({ signIn }: { readonly signIn: SignInDetails | undefined }) {
  const headerSession = useSuiteHeader().session;
  const frame = useSystemFrame();
  if (headerSession === undefined || signIn === undefined || frame === null) return null;
  return <SessionChip text={chipText(signIn)} onOpen={() => frame.setSessionSheetOpen(true)} />;
}

interface BarProps {
  readonly systemName: string;
  /** El acceso «Ir al portal» de la barra desde `medium` (`SystemFrameProps.portalLink`). */
  readonly portalLink: boolean;
  readonly systemSwitcher?: SystemSwitcher | undefined;
  readonly compact: boolean;
  /** La pantalla pinta su cabecera dentro de la barra (compact): el marco no repite el sistema ni el botón de menú. */
  readonly withPageHeader: boolean;
  readonly menuOpen: boolean;
  readonly scrolled: boolean;
  readonly onSlot: (node: HTMLElement | null) => void;
  readonly onMenu: () => void;
  /** Extremo derecho de la barra (`BarActions`): la barra lo coloca, no conoce sus datos. */
  readonly children: ReactNode;
}

/**
 * Top app bar small de 64 dp. Desde `medium` es la cabecera de la suite (ADR-0245 D4.1), en este orden fijo:
 * conmutador de sistemas, marca, sistema actual, perfil y sede, [campana], ayuda y menú de usuario, sobre
 * `surface-container` (el lienzo de Drive con la «Superficie suave» de la guía Doukast, D-055) y sin sombra. En `compact` sus extremos los pinta la pantalla si se registra (menú o «Volver»,
 * título y acciones) y la barra conserva «Ayuda» y la cuenta (WCAG 3.2.6); el conmutador va entonces en el cajón.
 * Sin `portalLink` no hay conmutador: la marca es la salida al portal. En `compact` el fondo cambia con el
 * desplazamiento en 200 ms (UI-04); con movimiento reducido es instantáneo.
 */
export function TopBar({ systemName, portalLink, systemSwitcher, compact, withPageHeader, menuOpen, scrolled, onSlot, onMenu, children }: BarProps) {
  const showBrand = !(compact && withPageHeader);
  return (
    // z-40: por encima de lo fijo del contenido (las pestañas pegajosas de los formularios van en z-30), así sus menús
    // (cuenta, notificaciones) nunca quedan debajo.
    <header
      data-scrolled={compact && scrolled ? '' : undefined}
      className={joinClasses(
        'sticky top-0 z-40 flex h-16 items-center gap-1 px-4',
        compact
          ? 'bg-surface transition-colors duration-(--md-sys-motion-duration-short4) ease-standard data-scrolled:bg-surface-container'
          : 'bg-surface-container',
      )}
    >
      {compact && showBrand && (
        <IconButton aria-label={FRAME_TEXTS.openMenu} aria-expanded={menuOpen} onClick={onMenu}>
          <Icon name="menu" />
        </IconButton>
      )}
      {!compact && <SwitcherOrPortal systemName={systemName} systemSwitcher={systemSwitcher} portalLink={portalLink} />}
      {showBrand && <BarBrand withText={!compact} systemName={systemName} />}
      <div ref={onSlot} className={compact && withPageHeader ? 'flex min-w-0 flex-1 items-center gap-1' : 'hidden'} />
      {showBrand && <div className="flex-1" />}
      {children}
    </header>
  );
}

/**
 * Extremo derecho de la barra: perfil y sede, [campana], ayuda y la cuenta, siempre al final. La hoja «Tu sesión» la
 * comparten el avatar y el chip de contexto de `compact`: su estado vive en `SystemFrameContext`.
 */
export function BarActions({
  systemName,
  signIn,
  accountExtras,
  settingsLink,
  notifications,
}: Pick<SystemFrameProps, 'systemName' | 'signIn' | 'accountExtras'> & {
  readonly settingsLink: SystemFrameProps['settingsLink'] | undefined;
  readonly notifications: boolean;
}) {
  const frame = useSystemFrame();
  return (
    <>
      {signIn !== undefined && <SignInIndicator signIn={signIn} />}
      {/* «Idioma» como en el portal y UMS (D-037 de satelite_ssm, G-703). */}
      <LanguageButton />
      {notifications && <NotificationsButton />}
      {settingsLink !== undefined && (
        <Tooltip text={settingsLink.label}>
          <Link to={settingsLink.to} aria-label={settingsLink.label} className={iconButtonStyles()}>
            <Icon name="settings" />
          </Link>
        </Tooltip>
      )}
      <HelpButton />
      <AccountMenu
        currentSystem={systemName}
        sheetOpen={frame?.sessionSheetOpen}
        onSheetOpenChange={frame?.setSessionSheetOpen}
        {...(accountExtras === undefined || accountExtras === null ? {} : { prototypeTools: accountExtras })}
      >
        {signIn !== undefined && <SignInInAccount signIn={signIn} systemName={systemName} />}
      </AccountMenu>
    </>
  );
}
