import { Button, InlineNotice, Logo, SelectField, TextField, useDocumentTitle } from '@suite/ui';
import { useId, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import type { SignInTenant, Site } from '@suite/contracts';
import { MDM_TENANTS, findTenant, type MdmTestUser } from '../session/mdm-session.ts';
import { describeTestUser, findTestUser, findTestUserIn, testUsersOf } from '../session/mdm-test-users.ts';
import { publishedKit, readBrandingRecord, type BrandKit } from '@suite/studio';
import { TenantTheme } from '../studio/TenantTheme.tsx';
import { browserStudioStore } from '../studio/tenant-configuration.ts';
import { useSession } from '../session/SessionContext.tsx';
import { startPrototype } from '../access-prototype/prototype-session.ts';
import { ACCESS_TEXTS } from '../access-prototype/texts.ts';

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

/**
 * La persona y el tenant con los que se entra, o el motivo por el que no: cada persona de prueba solo entra a su tenant
 * (D-056), como en la suite, donde fuera de su tenant la cuenta no existe.
 */
function checkSignIn(tenantCode: string, username: string): { readonly user: MdmTestUser; readonly tenant: SignInTenant } | { readonly error: string } {
  const tenant = findTenant(tenantCode);
  if (tenant === undefined) return { error: 'Elige la empresa (tenant) a la que entras.' };
  const user = findTestUser(username);
  if (user === undefined) return { error: 'No reconocemos ese usuario. Elige uno de «Usuarios de prueba».' };
  if (user.tenant !== tenant.code) return { error: `Ese usuario no pertenece a ${tenant.name}: elige uno de sus «Usuarios de prueba».` };
  return { user, tenant };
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
  const chosenUser = findTestUserIn(tenantCode, username);
  // Con perfil de MDM en varias sedes, se elige con cuál entrar; con una sola, se entra directo a ella.
  const sites = chosenUser !== undefined && chosenUser.sites.length > 1 ? chosenUser.sites : null;

  function onSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = checkSignIn(tenantCode, username);
    if ('error' in checked) {
      setError(checked.error);
      return;
    }
    signIn(checked.user, checked.tenant, site);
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
            // Las personas de prueba son de cada tenant: la elegida en otro ya no vale.
            setUsername('');
            setSite(undefined);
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
        tenant={findTenant(tenantCode)}
        onPick={(user) => {
          setUsername(user.id);
          setSite(undefined);
          setError(undefined);
          submitRef.current?.focus();
        }}
      />
      <PrototypeEntry locked={locked} />
      <p className="text-body-small text-on-surface-variant">Prototipo: los usuarios son de prueba y no corresponden a cuentas reales.</p>
      <SignInFooter text={kit?.identity.footerText ?? null} />
    </main>
  );
}

/**
 * Entrada al prototipo «niveles de acceso con UMS» (PADR-SSM-005, borrador), que solo existe en modo simulado, como esta pantalla.
 * Entra como Bruno Díaz en Callao, sin UMS y con el panel «Mi acceso en MDM» abierto: el primer caso de la especificación. No se
 * ofrece si el lanzador de la suite fijó el tenant: el prototipo es del tenant DEMO.
 */
function PrototypeEntry({ locked }: { readonly locked: SignInTenant | undefined }) {
  const { openSession } = useSession();
  const navigate = useNavigate();
  const titleId = useId();
  if (locked !== undefined) return null;
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2 rounded-xl border border-outline-variant p-4">
      <h2 id={titleId} className="text-title-small">
        {ACCESS_TEXTS.entryTitle}
      </h2>
      <p className="text-body-medium text-on-surface-variant">{ACCESS_TEXTS.entryBody}</p>
      <Button
        variant="tonal"
        icon="tune"
        className="self-start"
        onClick={() => {
          startPrototype(openSession);
          void navigate(HOME, { replace: true });
        }}
      >
        {ACCESS_TEXTS.entryAction}
      </Button>
    </section>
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

/**
 * Las personas de prueba del tenant elegido (D-051, D-056), para no tener que recordar su usuario. La lista dice de qué tenant
 * son y cambia al cambiar el tenant; con el que fijó el lanzador, solo las de ese.
 */
function TestUsersMenu({ tenant, onPick }: { readonly tenant: SignInTenant | undefined; readonly onPick: (user: MdmTestUser) => void }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const popupId = useId();
  const headingId = useId();
  const users = tenant === undefined ? [] : testUsersOf(tenant.code);
  return (
    <div className="relative">
      <Button variant="outlined" aria-haspopup="menu" aria-expanded={menuOpen} aria-controls={popupId} onClick={() => setMenuOpen((open) => !open)}>
        Usuarios de prueba
      </Button>
      {menuOpen ? (
        <div id={popupId} className="mt-2 flex flex-col rounded-md bg-surface-container py-2 shadow">
          <p id={headingId} className="px-4 pt-1 pb-2 text-label-large text-on-surface-variant">
            {tenant === undefined ? 'Elige primero la empresa (tenant)' : `Usuarios de prueba de ${tenant.name}`}
          </p>
          {users.length === 0 ? (
            tenant !== undefined && <p className="px-4 pb-2 text-body-medium">Este tenant no tiene usuarios de prueba en MDM.</p>
          ) : (
            <div role="menu" aria-labelledby={headingId} className="flex flex-col">
              {users.map((user) => (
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
          )}
        </div>
      ) : null}
    </div>
  );
}
