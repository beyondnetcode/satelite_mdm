import { createContext } from 'react';
import type { MdmAction } from '../domain/permissions.ts';

/** Por qué no se puede una acción y qué hacer (la misma forma que `GuardBlock` de `@suite/ui`). */
export interface AccessBlock {
  readonly reason: string;
  readonly exit: string | null;
}

/**
 * COSTURA DEL PROTOTIPO «NIVELES DE ACCESO» (PADR-SSM-005 y PADR-SSM-002, borradores de `satelite_ssm`). Solo la usa el anfitrión
 * de MDM autónomo en modo simulado: sustituye la matriz rol × acción de `domain/permissions.ts` por lo que deduce del token
 * simulado. El token lleva rol y sede, nunca permisos; MDM traduce el rol a las funciones de su manifiesto, con sus roles de serie
 * y los roles propios del tenant. En producción nadie la provee (`null`) y MDM decide como siempre. Ocultar o bloquear no es
 * control de acceso: el servidor decide igualmente (ADR-0165 P-SEC-01).
 */
export interface MdmAccessOverride {
  /** Nombre del rol del token para la cabecera («Analista de sedes»). */
  readonly roleLabel: string;
  readonly can: (action: MdmAction) => boolean;
  /**
   * Por qué el rol del token no puede `action` en su sede y qué hacer. La acción se muestra bloqueada con su motivo, sin ocultarla,
   * porque depende de la sede (UI-SIL-001, «Guardas de acciones»). `null`: no hay nada que explicar y se oculta, como siempre.
   */
  readonly blockOf: (action: MdmAction) => AccessBlock | null;
}

export const MdmAccessOverrideContext = createContext<MdmAccessOverride | null>(null);
