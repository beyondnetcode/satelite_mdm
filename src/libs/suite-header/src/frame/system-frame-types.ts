import type { BusinessUnitRef } from '@suite/contracts';
import type { ReactNode } from 'react';
import type { SystemEntry, SystemPrimaryAction } from './SystemNavigation.tsx';

/** Datos de ingreso que la cabecera muestra como texto (US-SIL-004 escenario 6): la sede viene de UMS, sin cambiarla. */
export interface SignInDetails {
  readonly fullName: string;
  readonly roleLabel: string;
  readonly site: string;
  /**
   * Cómo se rotula `site` en el menú de cuenta; por omisión «Sede:». Un sistema que se segmenta solo por tenant (MDM, D-059)
   * pasa en `site` el nombre del tenant y aquí `FRAME_TEXTS.tenant`.
   */
  readonly siteLabel?: string;
  /**
   * La unidad de negocio del perfil vigente del sistema (organizacion_arch#ADR-0296 D6.4; la unidad es de cada perfil, no de la
   * sesión, ADR-0287): `null` si el perfil ve todas las unidades heredadas. Usa `profileBusinessUnit(profile)`, que lee una
   * sesión sin el campo como `null`. Con ella la cabecera dice «Nombre · Rol · Sistema · Sede · Unidad»; si el sistema aún no
   * la pasa (ausente), conserva «Nombre · Rol · Sede» (expand de expand/contract).
   */
  readonly businessUnit?: BusinessUnitRef | null;
}

/** Un sistema al que se puede saltar desde la cabecera: código, nombre y la dirección de entrada, ya resuelta. */
export interface SwitchableSystem {
  readonly code: string;
  readonly name: string;
  readonly href: string;
}

export interface SystemSwitcher {
  /** Dirección del inicio de la suite (S-02). */
  readonly suiteHome: string;
  readonly systems: readonly SwitchableSystem[];
}

export interface SystemFrameProps {
  /** Código corto del sistema montado («SIL», «MDM»): título de la barra y nombre de la navegación. */
  readonly systemName: string;
  /** Destinos sueltos o agrupados (`NavGroup`): la lista plana de siempre sigue siendo válida. */
  readonly destinations: readonly SystemEntry[];
  /** Acción principal (FAB). Quien llama la omite si el perfil no puede ejecutarla. */
  readonly primaryAction?: SystemPrimaryAction | undefined;
  /** Nombre, rol, sede y, si el sistema la pasa, unidad de ingreso: en la barra desde `medium` y en el menú de cuenta. */
  readonly signIn?: SignInDetails | undefined;
  /** Ítems que el sistema añade al menú de cuenta antes de «Cerrar sesión» (p. ej. herramientas del prototipo, R-11). */
  readonly accountExtras?: ReactNode;
  /**
   * Acceso fijo a la configuración del sistema en el tenant (Studio, D-053): un botón de icono en la cabecera, antes de
   * «Ayuda», siempre a la vista. Sin él, no se pinta.
   */
  readonly settingsLink?: { readonly to: string; readonly label: string };
  /** Muestra la campana de la suite (por omisión, sí). */
  readonly notifications?: boolean;
  /**
   * El acceso «Ir al portal», forma degradada del conmutador de sistemas (ADR-0245 D4.5): el icono de la cabecera desde
   * `medium` y un destino del cajón de `compact` (por omisión, sí). Con `false` (SIL, D-081) la marca «Suite» es
   * la salida al portal en todos los tamaños: en la barra y, en `compact`, en la cabecera del cajón, donde también está
   * cuando la pantalla oculta la marca de la barra con su propia cabecera.
   */
  readonly portalLink?: boolean;
  /**
   * «Cambiar de sistema» completo (D-037 de satelite_ssm): con él, el icono de apps abre el menú del portal —«Inicio de la
   * suite» y los sistemas de la sesión— en lugar de ser solo el enlace «Ir al portal». Sin él, queda la forma degradada.
   */
  readonly systemSwitcher?: SystemSwitcher;
  /** Pie del contenido, dentro de `<main>`. */
  readonly footer?: ReactNode;
  /**
   * Dónde aparece el FAB flotante de `compact`. Por omisión, en las pantallas de primer nivel (la dirección exacta de
   * un destino).
   */
  readonly showCompactFab?: (pathname: string) => boolean;
  /** Pantallas que en `compact` son un diálogo de pantalla completa con su propia barra: el marco no pinta la suya. */
  readonly hidesBarInCompact?: (pathname: string) => boolean;
  /**
   * Clave de pantalla: el foco pasa a `<main>` cuando cambia. Por omisión, la dirección completa; un sistema con
   * pestañas en la dirección la recorta para no robar el foco al cambiar de pestaña.
   */
  readonly screenKey?: (pathname: string) => string;
  readonly children: ReactNode;
}
