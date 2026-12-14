import type { OperationRegime, OperationType } from '@mdm/contracts';
import { Link } from 'react-router';
import { typesOfRegime } from '../../../domain/logistics-catalog.ts';
import { operationTypesByRegimePath } from '../../mdm-roots.ts';
import { CATALOG_STATE_TEXTS } from '../logistics-catalog/catalog-texts.ts';
import { OPERATION_REGIME_TEXTS as T } from './texts.ts';

/** D-1062: cuántos tipos de operación usan el régimen, con el enlace a «Tipos de operación» filtrado por él. */
export function RegimeTypesCell({ regime, types }: { readonly regime: OperationRegime; readonly types: readonly OperationType[] }) {
  const count = typesOfRegime(types, regime.code).length;
  if (count === 0) return <span className="text-on-surface-variant">{T.typesCount(0)}</span>;
  return (
    <Link to={operationTypesByRegimePath(regime.code)} aria-label={T.typesLink(count, regime.name)} className="target-48 inline-flex items-center underline underline-offset-2">
      {T.typesCount(count)}
    </Link>
  );
}

/** En los detalles y en la edición del régimen: sus tipos de operación, por código, con su estado. */
export function RegimeTypesList({ regime, types }: { readonly regime: OperationRegime; readonly types: readonly OperationType[] }) {
  const own = typesOfRegime(types, regime.code);
  if (own.length === 0) return <span className="text-on-surface-variant">{T.typesNone}</span>;
  return (
    <div className="flex flex-col gap-1">
      <ul aria-label={T.typesOf} className="flex flex-col gap-1">
        {own.map((type) => (
          <li key={type.code}>
            <span translate="no">{type.code}</span> · {type.name}
            {type.status === 'Active' ? '' : ` (${CATALOG_STATE_TEXTS.inactive.toLocaleLowerCase('es')})`}
          </li>
        ))}
      </ul>
      <Link to={operationTypesByRegimePath(regime.code)} className="target-48 inline-flex items-center text-label-large underline underline-offset-2">
        {T.typesLink(own.length, regime.name)}
      </Link>
    </div>
  );
}
