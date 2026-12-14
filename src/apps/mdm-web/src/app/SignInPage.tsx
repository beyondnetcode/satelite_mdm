import { Button, InlineNotice, TextField, useDocumentTitle } from '@suite/ui';
import { useId, useRef, useState, type SyntheticEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { MDM_TEST_USERS, describeTestUser, findTestUser } from '../session/mdm-session.ts';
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
 * Acceso a MDM autónomo (D-051): un mock propio, sin la Shell. Elige una persona de prueba por su usuario; no hay
 * clave porque no hay autenticación real hasta integrar UMS (G-124).
 */
export function SignInPage() {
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
    if (user === undefined) {
      setError('No reconocemos ese usuario. Elige uno de «Usuarios de prueba».');
      return;
    }
    signIn(user);
    void navigate(returnPath(location.state), { replace: true });
  }

  return (
    <main id="contenido" className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 p-6">
      <header className="flex flex-col gap-2">
        <p className="text-title-medium text-primary">MDM · Datos Maestros</p>
        <h1 className="text-headline-medium">Inicia sesión</h1>
        <p className="text-body-medium text-on-surface-variant">Usa tu usuario de prueba para entrar a MDM.</p>
      </header>
      {error === undefined ? null : (
        <InlineNotice severity="error" title="No pudimos iniciar sesión" announce>
          {error}
        </InlineNotice>
      )}
      <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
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
    </main>
  );
}
