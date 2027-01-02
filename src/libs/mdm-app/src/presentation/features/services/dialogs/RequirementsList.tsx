import { problemFrom } from '@mdm/contracts';
import { Link, useParams } from 'react-router';
import { servicePath } from '../../../mdm-roots.ts';
import { DIALOG_TEXTS as T, requirementText, untaxedUsageText, withdrawnCodeText } from '../texts.ts';

/**
 * Lo que falta para activar (`409` `service.activation.requirements_unmet`, API-MDM-004 §6.2): cada requisito con su
 * texto y un enlace a la pestaña que lo corrige (UI-MDM-003 §5, D-SRV-01). Sin la extensión, nada.
 */
export function RequirementsList({ error }: { readonly error: unknown }) {
  const { serviceId = '' } = useParams();
  const activation = problemFrom(error)?.activation;
  if (activation === undefined || activation.unmetRequirements.length === 0) return null;
  return (
    <div className="mt-1 flex flex-col gap-1">
      <p>{T.requirementsTitle}</p>
      <ul className="flex list-disc flex-col gap-1 ps-5">
        {activation.unmetRequirements.map((requirement) => {
          const { text, tab } = requirementText(requirement, activation.usageKinds);
          return (
            <li key={requirement}>
              {text}{' '}
              <Link className="underline" to={servicePath(serviceId, tab === 'details' ? 'details' : 'usages')}>
                {T.goTo(tab)}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * El mismo `409` al abrir un uso de un servicio publicado (S-13 y S-17, G-785): no se pide una activación, así que dice
 * qué uso necesita tributación y en qué día, o que lleva un código desactivado. Sin la extensión, nada.
 */
export function UntaxedUsage({ error }: { readonly error: unknown }) {
  const activation = problemFrom(error)?.activation;
  if (activation === undefined) return null;
  const unmet = new Set<string>(activation.unmetRequirements);
  return (
    <>
      {unmet.has('usage_tax_treatment_missing') && <p>{untaxedUsageText(activation.usageKinds)}</p>}
      {unmet.has('tax_code_inactive') && <p>{withdrawnCodeText()}</p>}
    </>
  );
}
