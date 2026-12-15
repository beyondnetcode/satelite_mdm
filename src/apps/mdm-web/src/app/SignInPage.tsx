import { Button, InlineNotice, Logo, SelectField, TextField, useDocumentTitle } from '@suite/ui';
import { useId, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { MDM_TENANTS, MDM_TEST_USERS, describeTestUser, findTenant, findTestUser } from '../session/mdm-session.ts';
import { publishedKit, readBrandingRecord, type BrandKit } from '@suite/studio';
import { TenantTheme } from '../studio/TenantTheme.tsx';
import { browserStudioStore } from '../studio/tenant-configuration.ts';
import { useSession } from '../session/SessionContext.tsx';

const HOME = '/mdm/organizaciones';

/** De dónde venía la persona antes de que la guarda la mandara aquí; solo rutas propias. */
function returnPath(state: unknown): string {
  if (typeof state === 'object' && state !== null && 'from' in state && typeof state.from === 'string' && state.from.startsWith('/mdm')) {
    return state.from;
  }
  return HOME;
}

/**
 * Acceso a MDM autónomo (D-051): un mock propio, sin la Shell. Se elige el tenant (SaaS multi-tenant, D-053) y una persona
 * de prueba por su usuario; no hay clave porque no hay autenticación real hasta integrar UMS (G-124). La pantalla toma la
 * marca del tenant elegido.
 */
export function SignInPage() {
  const [tenantCode, setTenantCode] = useState(MDM_TENANTS[0]?.code ?? '');
  const [store] = useState(browserStudioStore);
  const tenant = findTenant(tenantCode);
  // Solo lo PUBLICADO: el borrador del tenant no se muestra a quien aún no inició sesión (D-054).
  const kit = useMemo(() => (tenant === undefined ? null : publishedKit(readBrandingRecord(store, tenant.code), tenant.name)), [store, tenant]);
  return kit === null ? (
    <SignInForm tenantCode={tenantCode} onTenantChange={setTenantCode} />
  ) : (
    <TenantTheme kit={kit}>
      <SignInForm tenantCode={tenantCode} onTenantChange={setTenantCode} kit={kit} />
    </TenantTheme>
  );
}

function SignInForm({
  tenantCode,
  onTenantChange,
  kit,
}: {
  readonly tenantCode: string;
  readonly onTenantChange: (code: string) => void;
  readonly kit?: BrandKit;
}) {
  const productName = kit?.identity.productName;
  const tagline = kit?.identity.tagline ?? null;
  const footerText = kit?.identity.footerText ?? null;
  const image = kit?.assets.institutionalImage ?? null;
  useDocumentTitle('Iniciar sesión', 'MDM');
  const { session, signIn } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const submitRef = useRef<HTMLButtonElement>(null);

  if (session !== null) return <Navigate to={returnPath(location.state)} replace />;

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
    signIn(user, tenant);
    void navigate(returnPath(location.state), { replace: true });
  }

  return (
    <main id="contenido" className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 p-6">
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
            setError(undefined);
          }}
        />
        <Button ref={submitRef} type="submit" variant="filled">
          Iniciar sesión
        </Button>
      </form>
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
                  setUsername(user.id);
                  setError(undefined);
                  setMenuOpen(false);
                  submitRef.current?.focus();
                }}
              >
                <span className="text-body-large">Usar a {user.fullName}</span>
                <span className="text-body-small text-on-surface-variant">{describeTestUser(user)}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <p className="text-body-small text-on-surface-variant">Prototipo: los usuarios son de prueba y no corresponden a cuentas reales.</p>
      {footerText !== null && <p className="text-body-small text-on-surface-variant">{footerText}</p>}
    </main>
  );
}
