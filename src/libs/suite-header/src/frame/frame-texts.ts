/** Textos exactos del marco común de un sistema (anexo A1 §4; UI-SIL-001 §4.2). */
export const FRAME_TEXTS = {
  openMenu: 'Abrir menú de navegación',
  closeMenu: 'Cerrar menú de navegación',
  collapseMenu: 'Plegar menú de navegación',
  /** Texto visible del pie del riel; el nombre accesible es `collapseMenu`, que lo contiene. */
  collapseMenuShort: 'Plegar menú',
  expandMenu: 'Desplegar menú de navegación',
  portal: 'Ir al portal',
  /** «Cambiar de sistema» (D-037 de satelite_ssm): el mismo menú que el portal. */
  switcher: 'Cambiar de sistema',
  suiteHome: 'Inicio de la suite',
  currentSystem: 'Estás en este sistema',
  role: 'Rol:',
  site: 'Sede:',
  /** Para un sistema que se segmenta solo por tenant, como MDM (D-059). */
  tenant: 'Tenant:',
  system: 'Sistema:',
  /** La unidad de negocio del perfil (organizacion_arch#ADR-0296 D6.4). */
  businessUnit: 'Unidad:',
  /** Nombre accesible del riel y del cajón: «Navegación de SIL». */
  navigation: (systemName: string) => `Navegación de ${systemName}`,
} as const;
