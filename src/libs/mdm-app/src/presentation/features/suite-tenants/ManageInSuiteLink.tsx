import { buttonStyles } from '@suite/ui';
import { useTenantAdminUrl } from '../../../application/suite-tenant-admin.ts';
import { SUITE_TENANT_TEXTS as T } from './texts.ts';

/** «Administrar en la suite» (D-082): sale de MDM, así que es un enlace de página completa y no una ruta. */
export function ManageInSuiteLink() {
  const url = useTenantAdminUrl();
  return url === null ? null : (
    <a href={url} className={buttonStyles('tonal')}>
      {T.manage}
    </a>
  );
}
