import type { IdentifierScheme } from '@mdm/contracts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { ToggleStatusDialog } from '../../common/dialogs/ToggleStatusDialog.tsx';
import type { IdentifierSchemeCache } from '../../../application/identifier-scheme-writes.ts';
import { IDENTIFIER_SCHEME_DIALOG_TEXTS as T } from './texts.ts';

interface Props {
  readonly scheme: IdentifierScheme;
  readonly action: 'deactivate' | 'activate';
  readonly cache: IdentifierSchemeCache;
  readonly onClose: () => void;
}

/**
 * Desactivar o reactivar un tipo de documento (C-16, C-17, 0.7.0): desactivar explica que los documentos ya registrados se
 * conservan y que no se registran nuevos.
 * Lo común (versión, `412`, «Recargar y revisar», aviso de éxito) está en `ToggleStatusDialog`.
 */
export function ToggleIdentifierSchemeDialog({ scheme, action, cache, onClose }: Props) {
  const gateway = useMdmGateway();
  return (
    <ToggleStatusDialog
      action={action}
      subject={scheme.name}
      identity={<p className="text-body-large text-on-surface">{`${scheme.name} (${scheme.code})`}</p>}
      version={scheme.version}
      texts={T}
      conflictText={T.toggleConflict}
      notFoundSubject="el tipo de documento"
      operations={{ deactivate: 'C-16', activate: 'C-17' }}
      write={(version) => (action === 'deactivate' ? gateway.deactivateIdentifierScheme(scheme.code, version) : gateway.activateIdentifierScheme(scheme.code, version))}
      reload={() => cache.reload(scheme.code)}
      afterWrite={() => cache.afterWrite()}
      onClose={onClose}
    />
  );
}
