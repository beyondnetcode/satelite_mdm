import type { Currency } from '@mdm/contracts';
import type { CurrencyCache } from '../../../application/currency-queries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { ToggleStatusDialog } from '../../common/dialogs/ToggleStatusDialog.tsx';
import { CURRENCY_DIALOG_TEXTS as T } from './texts.ts';

interface Props {
  readonly currency: Currency;
  readonly action: 'deactivate' | 'activate';
  readonly cache: CurrencyCache;
  readonly onClose: () => void;
}

/** Desactivar o reactivar una moneda (RS-07 y RS-08, G-729). La que usa un país no se desactiva: lo dice el servidor (`currency.in_use`). */
export function ToggleCurrencyDialog({ currency, action, cache, onClose }: Props) {
  const gateway = useMdmGateway();
  return (
    <ToggleStatusDialog
      action={action}
      subject={currency.name}
      identity={<p className="text-body-large text-on-surface">{`${currency.name} (${currency.code})`}</p>}
      version={currency.version}
      texts={T}
      conflictText={T.toggleConflict}
      notFoundSubject="la moneda"
      operations={{ deactivate: 'RS-07', activate: 'RS-08' }}
      write={(version) => (action === 'deactivate' ? gateway.deactivateCurrency(currency.code, version) : gateway.activateCurrency(currency.code, version))}
      reload={() => cache.reload(currency.code)}
      afterWrite={() => cache.afterWrite()}
      onClose={onClose}
    />
  );
}
