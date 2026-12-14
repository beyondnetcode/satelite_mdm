import type { ReactNode } from 'react';
import type { IconName } from './Icon.tsx';

/* Contrato de la search bar (`SearchBar.tsx`): lo que la pantalla le da y lo que recibe de vuelta. */

/**
 * Sugerencia de la barra: una búsqueda lista para lanzar, un reciente o una acción («Búsqueda avanzada»). La barra no
 * sabe de qué dominio viene: la pantalla la construye con su contexto (organizaciones, expedientes, lugares…).
 */
export interface SearchSuggestion {
  readonly id: string;
  readonly label: string;
  readonly icon?: IconName | undefined;
  /** Texto que queda en la barra al elegirla (`''` si la búsqueda se muestra fuera, p. ej. como chip). */
  readonly barText: string;
  readonly onSelect: () => void;
  /** Segunda línea: el tipo o los datos que distinguen la coincidencia («Cliente · 20100412447»). */
  readonly supportText?: string | undefined;
  /** Lo escrito: si la etiqueta empieza por ello, ese tramo va en `body-large-emphasized` (autocompletar de M3). */
  readonly match?: string | undefined;
  /** Va tras un divisor `outline-variant`: p. ej. una acción después de las coincidencias. */
  readonly separated?: boolean | undefined;
}

/** Lo que la pantalla ofrece para el texto escrito: sugerencias y, en la search view, su título y estado. */
export interface SearchSuggestions {
  readonly items: readonly SearchSuggestion[];
  /** Cuál va resaltada de entrada (`null`: ninguna; `Enter` busca el texto). */
  readonly highlighted: number | null;
  /** Título visible de la lista en la search view: «Búsquedas recientes», «Coincidencias». */
  readonly title?: string | undefined;
  /** Ayuda, espera, error o «sin coincidencias», debajo de la lista. */
  readonly note?: string | undefined;
  readonly noteTone?: 'default' | 'error' | undefined;
  /** La consulta tarda: barra indeterminada sobre la lista, sin desplazar las filas. */
  readonly loading?: boolean | undefined;
  /** Acción de la cabecera de la lista, p. ej. «Borrar recientes». */
  readonly action?: ReactNode;
  /** Lo que anuncia la región en vivo (WCAG 4.1.3); por omisión, la nota o el número de sugerencias. */
  readonly announcement?: string | undefined;
}

/** Botón «Opciones de búsqueda» (`tune`) al final de la barra: abre el panel de búsqueda avanzada de la pantalla. */
export interface SearchOptionsTrigger {
  /** Nombre accesible, con los criterios aplicados si los hay: «Opciones de búsqueda, 2 aplicados». */
  readonly label: string;
  /** Criterios aplicados en el panel: la insignia del botón (0, sin insignia). */
  readonly applied: number;
  /** El panel está abierto (`aria-expanded`). */
  readonly expanded: boolean;
  readonly onOpen: () => void;
}

/** Lo que pide la pantalla a la barra tras `onSearch`: `rejected` deja la search view abierta (el texto no vale) y `cleared` vacía el campo. */
export type SearchOutcome = 'rejected' | 'cleared';

export interface SearchBarProps {
  /** Nombre accesible del campo y de la búsqueda. */
  readonly label: string;
  /** Texto de ayuda dentro del campo; por omisión, `label`. */
  readonly placeholder?: string;
  /** Texto vigente (el de la URL). */
  readonly value: string;
  // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- la mayoría de pantallas no devuelve nada
  readonly onSearch: (text: string) => SearchOutcome | void;
  /** Avisa del texto que se escribe (recortado), para que la pantalla consulte sus coincidencias. */
  readonly onType?: (text: string) => void;
  readonly maxLength?: number;
  readonly spellCheck?: boolean;
  /**
   * Alto visible: 48 dp por omisión (`h-search`, D-994 §3, densidad de Google Drive) o 56 dp, el de la search bar de
   * M3, solo si la pantalla lo pide expresamente.
   */
  readonly height?: 48 | 56;
  /**
   * Con ella la barra es un combobox del APG: al escribir se ofrecen búsquedas, sin lanzar ninguna (WCAG 3.2.2).
   * Recibe el texto recortado; sin `searchView`, nunca vacío.
   */
  readonly suggest?: (text: string) => SearchSuggestions;
  readonly options?: SearchOptionsTrigger;
  /**
   * Search view de M3: se abre al enfocar, también sin texto (p. ej. con los recientes), con título, nota, espera y
   * región en vivo; acoplada bajo la barra desde `medium` y a pantalla completa en `compact`.
   */
  readonly searchView?: boolean;
  /**
   * Dentro de un formulario (p. ej. buscar el lugar superior en un alta): la barra no puede ser otro `<form>`, así que
   * es un `div` con `role="search"` e Intro busca desde el teclado sin enviar el formulario que la contiene.
   */
  readonly nested?: boolean;
  /** Id de la ayuda visible que describe la barra (`aria-describedby`). */
  readonly describedBy?: string;
}
