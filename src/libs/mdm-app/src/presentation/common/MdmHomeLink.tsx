import { use } from 'react';
import { MdmSessionContext } from '../../application/session-context.ts';
import { mdmHomePath } from '../mdm-access.ts';
import { ORGANIZATIONS_PATH } from '../mdm-roots.ts';
import { BackLink } from './BackLink.tsx';
import { COMMON_TEXTS } from './common-texts.ts';

/** «Volver a…» la pantalla de inicio del rol en MDM (`mdmHomePath`). Sin sesión (no ocurre dentro de MDM), a «Organizaciones». */
export function MdmHomeLink() {
  const session = use(MdmSessionContext);
  const home = session === null ? ORGANIZATIONS_PATH : mdmHomePath(session.can);
  return <BackLink to={home}>{home === ORGANIZATIONS_PATH ? COMMON_TEXTS.backToOrganizations : COMMON_TEXTS.backToServices}</BackLink>;
}
