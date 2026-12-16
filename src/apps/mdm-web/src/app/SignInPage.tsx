import { Button, InlineNotice, Logo, SelectField, TextField, useDocumentTitle } from '@suite/ui';
import { useId, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import type { SignInTenant, Site } from '@suite/contracts';
import { MDM_TENANTS, MDM_TEST_USERS, describeTestUser, findTenant, findTestUser, type MdmTestUser } from '../session/mdm-session.ts';
import { publishedKit, readBrandingRecord, type BrandKit } from '@suite/studio';
import { TenantTheme } from '../studio/TenantTheme.tsx';
import { browserStudioStore } from '../studio/tenant-configuration.ts';
import { useSession } from '../session/SessionContext.tsx';

const HOME = '/mdm/organizaciones';

/**
 * Lo que la guarda deja al mandar aquí: la dirección a la que volver y, si llegó del lanzador de la suite, el código del tenant
 * que trae la URL (D-056), que el acceso fija.
 */
export interface SignInState {
  readonly from: string;
  readonly tenant?: string;
}

/** De dónde venía la persona antes de que la guarda la mandara aquí; solo rutas propias. */
function returnPath(state: unknown): string {
  if (typeof state === 'object' && state !== null && 'from' in state && typeof state.from === 'string' && state.from.startsWith('/mdm')) {
    return state.from;
  }
  return HOME;
}

/** El tenant que fijó el lanzador de la suite, si es uno de MDM; si no, el acceso deja elegirlo. */
function lockedTenant(state: unknown): SignInTenant | undefined {
  if (typeof state === 'object' && state !== null && 'tenant' in state && typeof state.tenant === 'string') return findTenant(state.tenant);
  return undefined;
}

/**
 * Acceso a MDM autónomo (D-051): un mock propio, sin la Shell. Se elige el tenant (SaaS multi-tenant, D-053) y una persona
 * de prueba por su usuario; no hay clave porque no hay autenticación real hasta integrar UMS (G-124). La pantalla toma la
 * marca del tenant elegido. Si llegó del lanzador de la suite con `?tenant=` (D-056), el tenant viene elegido y no se cambia: la
 * suite solo pasa la organización; la sede se elige aquí o, después, dentro de MDM.
 */
export function SignInPage() {
  const location = useLocation();
  const locked = lockedTenant(location.state as unknown);
  const [tenantCode, setTenantCode] = useState(locked?.code ?? MDM_TENANTS[0]?.code ?? '');
  const [store] = useState(browserStudioStore);
  const tenant = findTenant(tenantCode);
  // Solo lo PUBLICADO: el borrador del tenant no se muestra a quien aún no inició sesión (D-054).
  const kit = useMemo(() => (tenant === undefined ? null : publishedKit(readBrandingRecord(store, tenant.code), tenant.name)), [store, tenant]);
  return kit === null ? (
    <SignInForm tenantCode={tenantCode} onTenantChange={setTenantCode} locked={locked} />
  ) : (
    <TenantTheme kit={kit}>
      <SignInForm tenantCode={tenantCode} onTenantChange={setTenantCode} locked={locked} kit={kit} />
    </TenantTheme>
  );
}

function SignInForm({
  tenantCode,
  onTenantChange,
  locked,
  kit,
}: {
  readonly tenantCode: string;
  readonly onTenantChange: (code: string) => void;
  /** El tenant que fijó el lanzador de la suite: se muestra elegido y sin poder cambiarlo. */
  readonly locked: SignInTenant | undefined;
  readonly kit?: BrandKit;
}) {
  useDocumentTitle('Iniciar sesión', 'MDM');
  const { session, signIn } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [site, setSite] = useState<Site | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const submitRef = useRef<HTMLButtonElement>(null);

  // Una sesión de otro tenant que el que trae el lanzador no vale: se pide entrar de nuevo con el que llegó (D-056).
  const otherTenant = session !== null && locked !== undefined && session.tenant.code !== locked.code ? session.tenant : null;
  if (session !== null && otherTenant === null) return <Navigate to={returnPath(location.state)} replace />;
  const chosenUser = findTestUser(username);
  // Con perfil de MDM en varias sedes, se elige con cuál entrar; con una sola, se entra directo a ella.
  const sites = chosenUser !== undefined && chosenUser.sites.length > 1 ? chosenUser.sites : null;

  function onSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const user = findTestUser(username);
    const tenant = findTenant(tenantCode);
    if (tenant === undefined) {
      setError('Elige la empresa (tenant) a la que entras.');
      return;
    }
    if (user === undefined) {
      setError('No reconocemos ese usuario. Elige uno de «Usuarios de prueba».');
      return;
    }
    signIn(user, tenant, site);
    void navigate(returnPath(location.state), { replace: true });
  }

  return (
    <main id="contenido" className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 p-6">
      <SignInHeader kit={kit} />
      {otherTenant !== null && locked !== undefined && (
        <InlineNotice severity="info" title={`Entra a ${locked.name}`}>
          Tu sesión abierta es de {otherTenant.name}: para abrir MDM con la organización que eligió la suite, inicia sesión de nuevo.
        </InlineNotice>
      )}
      {error === undefined ? null : (
        <InlineNotice severity="error" title="No pudimos iniciar sesión" announce>
          {error}
        </InlineNotice>
      )}
      <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
        <SelectField
          label="Empresa (tenant)"
          required
          options={MDM_TENANTS.map((item) => ({ id: item.code, name: item.name }))}
          value={tenantCode}
          disabled={locked !== undefined}
          {...(locked === undefined ? {} : { help: 'La eligió la suite al abrir MDM.' })}
          onChange={(event) => {
            onTenantChange(event.target.value);
            setError(undefined);
          }}
        />
        <TextField
          label="Usuario"
          required
          autoComplete="username"
          value={username}
          onChange={(event) => {
            setUsername(event.target.value);
            setSite(undefined);
            setError(undefined);
          }}
        />
        {sites !== null && <SiteField sites={sites} value={site} onChange={setSite} />}
        <Button ref={submitRef} type="submit" variant="filled">
          Iniciar sesión
        </Button>
      </form>
      <TestUsersMenu
        onPick={(user) => {
          setUsername(user.id);
          setSite(undefined);
          setError(undefined);
          submitRef.current?.focus();
        }}
      />
      <p className="text-body-small text-on-surface-variant">Prototipo: los usuarios son de prueba y no corresponden a cuentas reales.</p>
      <SignInFooter text={kit?.identity.footerText ?? null} />
    </main>
  );
}

function SignInFooter({ text }: { readonly text: string | null }) {
  return text === null ? null : <p className="text-body-small text-on-surface-variant">{text}</p>;
}

/** Logotipo, producto, lema e imagen del tenant elegido (D-054), y el título de la pantalla. */
function SignInHeader({ kit }: { readonly kit: BrandKit | undefined }) {
  const productName = kit?.identity.productName;
  const tagline = kit?.identity.tagline ?? null;
  const image = kit?.assets.institutionalImage ?? null;
  return (
    <header className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <Logo shape="isotype" background="light" size="bar" />
        <p className="text-title-medium text-primary">{productName === undefined ? 'MDM · Datos Maestros' : `${productName} · MDM`}</p>
      </div>
      {tagline !== null && <p className="text-body-large text-on-surface-variant">{tagline}</p>}
      {image !== null && <img src={image} alt="" className="aspect-video w-full rounded-lg object-cover" />}
      <h1 className="text-headline-medium">Inicia sesión</h1>
      <p className="text-body-medium text-on-surface-variant">Usa tu usuario de prueba para entrar a MDM.</p>
    </header>
  );
}

/** La sede con la que se entra, si la persona tiene perfil de MDM en varias: sin elegir, la primera (D-056). */
function SiteField({ sites, value, onChange }: { readonly sites: readonly Site[]; readonly value: Site | undefined; readonly onChange: (site: Site | undefined) => void }) {
  return (
    <SelectField
      label="Sede"
      required
      options={sites.map((item) => ({ id: item, name: item }))}
      value={value ?? sites[0]}
      help="Podrás cambiarla después desde tu cuenta, en MDM."
      onChange={(event) => onChange(sites.find((item) => item === event.target.value))}
    />
  );
}

/** Las personas de prueba (D-051), para no tener que recordar su usuario. */
function TestUsersMenu({ onPick }: { readonly onPick: (user: MdmTestUser) => void }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  return (
    <div className="relative">
      <Button variant="outlined" aria-haspopup="menu" aria-expanded={menuOpen} aria-controls={menuId} onClick={() => setMenuOpen((open) => !open)}>
        Usuarios de prueba
      </Button>
      {menuOpen ? (
        <div id={menuId} role="menu" aria-label="Usuarios de prueba" className="mt-2 flex flex-col rounded-md bg-surface-container py-2 shadow">
          {MDM_TEST_USERS.map((user) => (
            <button
              key={user.id}
              type="button"
              role="menuitem"
              className="state-layer flex w-full flex-col items-start px-4 py-2 text-left"
              onClick={() => {
                setMenuOpen(false);
                onPick(user);
              }}
            >
              <span className="text-body-large">Usar a {user.fullName}</span>
              <span className="text-body-small text-on-surface-variant">{describeTestUser(user)}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
