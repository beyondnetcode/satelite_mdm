import { createContext } from 'react';

/** Avisa de que se abrió una dirección en español (D-105); recibe su primer segmento, nunca la consulta ni un identificador. */
export type LegacyAddressReport = (area: string) => void;

/** Lo pone el anfitrión: detrás del gateway, este cuenta el uso; sin él, no se avisa a nadie. */
export const MdmLegacyAddressContext = createContext<LegacyAddressReport>(() => undefined);
