import { useEffect, useState } from 'react';
import { GATEWAY_SESSION_ENABLED } from '../session/gateway-session.ts';
import { fetchTenantAdminUrl } from './suite-tenant-admin.ts';

/** Dónde administra los tenants la persona de la sesión, o `null`. Con la sesión de prueba no hay suite: `null`. */
export function useTenantAdminUrl(sessionId: string): string | null {
  const [served, setServed] = useState<{ readonly session: string; readonly url: string | null } | null>(null);
  useEffect(() => {
    if (!GATEWAY_SESSION_ENABLED) return undefined;
    let alive = true;
    void fetchTenantAdminUrl().then((url) => {
      if (alive) setServed({ session: sessionId, url });
    });
    return () => {
      alive = false;
    };
  }, [sessionId]);
  return served?.session === sessionId ? served.url : null;
}
