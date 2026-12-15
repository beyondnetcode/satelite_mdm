import type { PageHelpContent } from '@suite/ui';

/**
 * Ayuda de pantalla de MDM (`PageHelp` de `@suite/ui`; pedido del propietario del 2026-11-26, D-1061, UI-MDM-001 §5.1):
 * qué es cada pantalla, para qué sirve y su relación clave con otras, en una a tres frases. Sin repetir el título, sin
 * explicar lo obvio y sin jerga técnica. Sustituye a los párrafos fijos que había bajo los títulos. Fuentes: UX-MDM-001,
 * UX-MDM-002, UX-MDM-005, UI-MDM-003, PRD-MDM y los contratos API-MDM-001 a 005. Toda pantalla de primer nivel de
 * `MdmRoutes` tiene su entrada; lo comprueba `page-help.test.tsx`.
 */
export const MDM_PAGE_HELP = {
  configuration: {
    summary:
      'Lo que MDM usa en este tenant: el nodo de comunicación con su backend y la simulación de red. Cada sección hereda de Studio, la configuración general del tenant, salvo que fijes aquí la propia de MDM. La marca se define en «Marca del tenant».',
  },
  branding: {
    summary:
      'La identidad visual con la que la suite se presenta a los usuarios de este tenant: logotipos, colores, tipografía y estilo. Prepárala como borrador, mírala en la vista previa y publícala cuando esté lista; los colores se ajustan solos para mantener el contraste accesible.',
  },
  organizations: {
    summary:
      'Las empresas y personas con las que trabaja Organización —clientes, proveedores, transportistas, agentes—, registradas una sola vez para toda la suite. Lo que hace cada una para Organización se indica con sus roles, en su ficha. Busca antes de registrar una nueva, para no duplicarla.',
  },
  tenants: {
    summary:
      'Cada inquilino es una empresa que usa la suite. Puede estar vinculado a una organización, de la que toma el nombre, el RUC y las sedes, o llevar sus propios datos. La gestión de usuarios y los demás sistemas lo reciben de aquí.',
  },
  roleTypes: {
    summary:
      'Los papeles que una organización puede cumplir para Organización: cliente, transportista, consignatario… Se asignan como roles en la ficha de cada organización, y los demás sistemas buscan organizaciones por su rol.',
  },
  relationshipKinds: {
    summary:
      'Los vínculos posibles entre organizaciones —matriz y filial, agente que actúa por otra…— y qué rol debe tener cada extremo. Un extremo sin roles admite cualquier organización; un cambio solo rige para las relaciones nuevas.',
  },
  identifierSchemes: {
    summary:
      'Los documentos que identifican a una organización en cada país, como el RUC o el RUT. Al registrar una organización solo se ofrecen los países y documentos activos aquí.',
  },
  contactTypes: {
    summary: 'Para qué se contacta a una persona de una organización: comercial, operaciones, cobranza, aduanas… Cada contacto de la ficha lleva uno de estos tipos.',
  },
  businessUnits: {
    summary:
      'Las líneas de negocio del grupo, como Depósito o Transportes. Se asignan a las empresas del grupo en su ficha, con los sistemas que usa cada una; una unidad desactivada no se asigna a nadie más.',
  },
  externalSystems: {
    summary:
      'Los sistemas donde también viven nuestros datos: los de la suite, los del grupo (como el ERP) y los de los clientes, con sus instancias y lo que guardan. Se eligen al vincular una referencia externa o al asignar sistemas a una unidad de negocio.',
  },
  services: {
    summary:
      'El catálogo único de los servicios que Organización vende y compra, con su tributación. Un servicio nace en borrador y su activación la aprueba otra persona. El precio no está aquí: se pacta en la tarifa de cada cliente o proveedor.',
  },
  serviceCategories: {
    summary: 'Agrupan los servicios por lo que se presta, como Aduanas o Almacenaje. Cada servicio tiene una categoría; desactivarla solo impide elegirla en servicios nuevos o editados.',
  },
  unitsOfMeasure: {
    summary: 'Cómo se cuenta un servicio: por contenedor, por día, por tonelada… Cada unidad lleva su equivalencia SUNAT para el comprobante.',
  },
  taxAffectationTypes: {
    summary: 'Cómo afecta el IGV a un servicio, por país (en Perú, el catálogo 07 de SUNAT). Cada servicio elige uno en su tributación.',
  },
  detractionCodes: {
    summary:
      'Los códigos de detracción de cada país (en Perú, el catálogo 54 de SUNAT) que un servicio usa en su tributación. La tasa cambia por resolución desde una fecha; por eso cada tramo tiene su vigencia.',
  },
  operationTypes: {
    summary:
      'El régimen es el marco legal o comercial de la operación, con su eje aduanero o comercial (p. ej., «Exportación definitiva»). El tipo de operación es la operación concreta que ORG ejecuta y que SIL guarda en el expediente (EXPO, IMPO…). Cada tipo pertenece a un régimen y no se activa si su régimen está inactivo; por eso los dos están aquí, en pestañas.',
  },
  containers: {
    summary: 'Los tipos, tamaños y tecnologías de contenedor que los sistemas ofrecen al registrar la carga. Un tipo refrigerado exige tecnología en SIL.',
  },
  dangerousGoods: {
    summary:
      'Las nueve clases de peligro de la ONU que el Código IMDG aplica al transporte marítimo, y sus IMO: las divisiones o, si la clase no se divide, la propia clase. Los sistemas solo ofrecen un IMO activo cuya clase también lo esté.',
  },
  cargoTypes: {
    summary:
      'Describen la carga de una solicitud de servicio en SIL: el tipo de producto dice qué se mueve y el tipo de embarque, cómo; de este se deduce el modo de transporte.',
  },
  vessels: {
    summary: 'Los buques con su número IMO, su bandera y la naviera que los opera. SIL y los demás sistemas los eligen de aquí.',
  },
  products: {
    summary:
      'Los productos que se mueven en las operaciones, con su subpartida arancelaria, sus tipos de producto y su manipulación. Si son carga peligrosa, llevan además su IMO y su número ONU.',
  },
  geography: {
    summary:
      'Los países y su división territorial —departamentos, provincias, distritos…— con sus códigos oficiales, como el ubigeo. Las direcciones de las organizaciones y los puertos se ubican en estos lugares.',
  },
  codeSchemes: {
    summary: 'Los sistemas de códigos con que una autoridad identifica países o lugares: ISO 3166, ubigeo, UN/LOCODE… Cada código oficial de un lugar pertenece a uno de ellos.',
  },
  geoSources: {
    summary:
      'De dónde llegan los datos geográficos y con qué licencia. La licencia decide si lo que llega de una fuente se marca «Uso interno»: solo una fuente redistribuible, con su evidencia, deja de marcarse.',
  },
  ports: {
    summary:
      'Los puertos, aeropuertos y demás lugares de comercio, con su código UN/LOCODE. La mayoría llega de la lista oficial de las Naciones Unidas mediante importaciones revisadas; los que faltan se dan de alta a mano.',
  },
  portImports: {
    summary: 'Cada carga de la lista UN/LOCODE se revisa aquí antes de aplicarse: qué puertos llegan nuevos, cuáles cambian y cuáles se retiran. Nada cambia en Puertos hasta que alguien con permiso la aprueba.',
  },
  portInstitutions: {
    summary:
      'Qué institución portuaria opera o administra cada puerto. La institución es una organización con el rol «Institución portuaria»; cada asociación une un puerto con una de ellas.',
  },
} as const satisfies Readonly<Record<string, PageHelpContent>>;

export type MdmHelpScreen = keyof typeof MDM_PAGE_HELP;
