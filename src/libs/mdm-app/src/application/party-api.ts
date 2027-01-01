import type { MdmGateway, SuiteTenantGateway } from '@mdm/contracts';
import type { QueryClient } from '@tanstack/react-query';
import { createContext, use } from 'react';
import type { MdmAction } from '../domain/permissions.ts';
import type { MdmSession } from './session-context.ts';

/*
 * SOCIOS DE NEGOCIO CON DATOS REALES (D-074, G-741). `mdm-api` sirve el núcleo del socio, los sitios, los puertos (D-077), Geografía (D-079), la configuración regional con sus monedas (D-102), los sistemas externos (D-106), las unidades de medida (D-109), las categorías de servicio (D-110), los servicios (D-111), los tipos de afectación y los códigos de detracción (D-119), las unidades de negocio y las relaciones entre socios con sus catálogos (D-114), los lugares de llenado de las sedes y las referencias externas de socios y servicios (D-118), y con qué empresas y unidades se usa cada servicio (D-120); el resto de MDM sigue en el simulador.
 * El corte es por ÁREA, no por operación: las pantallas de socios, «Tipos de rol», «Tipos de documento», «Tipos de relación», «Unidades de negocio», «Sitios», «Puertos», «Inquilinos» (D-082), «Geografía» (con sus sucesiones y zonas postales), «Configuración regional», «Monedas», «Sistemas externos», «Unidades de medida», «Categorías de servicio», «Afectaciones tributarias», «Detracciones» y «Servicios» hablan solo
 * con la API, con su propia caché, y las demás solo con el simulador. Así ninguna pantalla junta datos reales y de ejemplo.
 */

/** Lo entrega el anfitrión: hay sesión del gateway de la suite y, detrás, `mdm-api`. */
export const MdmPartyApiContext = createContext(false);

/** Con qué se atiende el área de socios: el cliente de `mdm-api` y su caché, aparte de la del simulador. */
export interface PartyAreaData {
  readonly gateway: MdmGateway;
  /** Los tenants reales y la empresa del propio (D-082), que el simulador no tiene. */
  readonly tenants: SuiteTenantGateway;
  readonly queryClient: QueryClient;
}

/** `null`: los socios salen del mismo origen que el resto de MDM. */
export const PartyAreaDataContext = createContext<PartyAreaData | null>(null);

/** `true` solo dentro del área de socios atendida por `mdm-api`. */
export const InPartyApiAreaContext = createContext(false);

/**
 * ¿Esta pantalla lee de `mdm-api`? Entonces no pinta lo que la API aún no guarda (G-741): contactos,
 * los IMO de un lugar de llenado (G-801), ubicación propia y la sede de la asociación de un servicio (G-809). Las sedes sí eligen su lugar en Geografía de la misma API.
 */
export function useInPartyApiArea(): boolean {
  return use(InPartyApiAreaContext);
}

/** ¿Hay tenants que mostrar en «Inquilinos»? Solo los reales de `mdm-api` (D-082, D-084); vale dentro y fuera del área. */
export function useServesTenants(): boolean {
  return use(PartyAreaDataContext) !== null;
}

/** Acciones cuya operación `mdm-api` aún no sirve: en el área de socios no se ofrecen, tenga el rol que tenga la persona. */
const NOT_SERVED: ReadonlySet<MdmAction> = new Set<MdmAction>([
  'contact.read',
  'contact.maintain',
  'roleType.maintain',
  'identifierScheme.maintain',
]);

/** La misma sesión, sin las acciones que `mdm-api` aún no sirve. */
export function withServedActions(session: MdmSession): MdmSession {
  return {
    ...session,
    can: (action) => !NOT_SERVED.has(action) && session.can(action),
    blockOf: (action) => (NOT_SERVED.has(action) ? null : session.blockOf(action)),
  };
}
