import { localized, type PageHelpContent } from '@suite/ui';

/**
 * Ayuda de pantalla de MDM (`PageHelp` de `@suite/ui`; pedido del propietario del 2026-11-26, D-1061, UI-MDM-001 §5.1):
 * qué es cada pantalla, para qué sirve y su relación clave con otras, en una a tres frases. Sin repetir el título, sin
 * explicar lo obvio y sin jerga técnica. Sustituye a los párrafos fijos que había bajo los títulos. Fuentes: UX-MDM-001,
 * UX-MDM-002, UX-MDM-005, UI-MDM-003, PRD-MDM y los contratos API-MDM-001 a 005. Toda pantalla de primer nivel de
 * `MdmRoutes` tiene su entrada; lo comprueba `page-help.test.tsx`.
 */
const MDM_PAGE_HELP_ES = {
  configuration: {
    summary:
      'Lo que MDM usa en este tenant: el nodo de comunicación con su backend y la simulación de red. Cada sección hereda de Studio, la configuración general del tenant, salvo que fijes aquí la propia de MDM.',
  },
  connections: {
    summary:
      'Los sistemas de este tenant que consumen datos de MDM, con una copia que se mantiene al día o con la API en línea. Crea la conexión, elige su dataset y prueba la respuesta: si sale bien, queda lista para consumir y puedes monitorearla.',
  },
  organizations: {
    summary:
      'Las empresas y personas con las que trabaja Organización —clientes, proveedores, transportistas, agentes—, registradas una sola vez para toda la suite. Lo que hace cada una para Organización se indica con sus roles, en su ficha. Busca antes de registrar una nueva, para no duplicarla.',
  },
  tenants: {
    summary:
      'Cada inquilino es una empresa que usa la suite. Puede estar vinculado a un socio de negocio, del que toma el nombre, el RUC y las sedes, o llevar sus propios datos. La gestión de usuarios y los demás sistemas lo reciben de aquí.',
  },
  roleTypes: {
    summary:
      'Los papeles que un socio de negocio puede cumplir para Organización: cliente, transportista, consignatario… Se asignan como roles en la ficha de cada socio de negocio, y los demás sistemas buscan socios de negocio por su rol.',
  },
  relationshipKinds: {
    summary:
      'Los vínculos posibles entre socios de negocio —matriz y filial, agente que actúa por otro…— y qué rol debe tener cada extremo. Un extremo sin roles admite cualquier socio de negocio; un cambio solo rige para las relaciones nuevas.',
  },
  identifierSchemes: {
    summary: 'Los documentos que identifican a un socio de negocio en cada país, como el RUC o el RUT. Al registrar un socio de negocio solo se ofrecen los países y documentos activos aquí.',
  },
  contactTypes: {
    summary: 'Para qué se contacta a una persona de un socio de negocio: comercial, operaciones, cobranza, aduanas… Cada contacto de la ficha lleva uno de estos tipos.',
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
    summary: 'Cómo se cuenta un servicio: por contenedor, por día, por tonelada… Cada unidad dice si es métrica o imperial, a cuánto equivale y su código para el comprobante.',
  },
  countrySettings: {
    summary: 'La moneda, la hora, el formato y las medidas que se proponen en cada país. Es para personalizar, no para ubicar: los lugares y direcciones están en Geografía. Cada tenant elige lo suyo en el Studio de la suite.',
  },
  currencies: {
    summary: 'Las monedas de la norma ISO 4217, con sus decimales. Cada país elige las suyas en «Configuración regional». Los tipos de cambio no van aquí: son de cada sistema.',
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
    summary: 'Describen la carga de una solicitud de servicio en SIL: el tipo de producto dice qué se mueve y el tipo de embarque, cómo; de este se deduce el modo de transporte.',
  },
  siteLocations: {
    summary: 'Los sitios concretos —almacenes, plantas, patios, oficinas— con su dirección, su punto y sus identificadores. Cada uno se registra una vez y lo usan los establecimientos de varios socios de negocio.',
  },
  vessels: {
    summary: 'Los buques con su número IMO, su bandera y la naviera que los opera. SIL y los demás sistemas los eligen de aquí.',
  },
  products: {
    summary: 'Los productos que se mueven en las operaciones, con su subpartida arancelaria, sus tipos de producto y su manipulación. Si son carga peligrosa, llevan además su IMO y su número ONU.',
  },
  geography: {
    summary:
      'Los países y su división territorial —departamentos, provincias, distritos…— con sus códigos oficiales, como el ubigeo. Las direcciones de los socios de negocio y los puertos se ubican en estos lugares.',
  },
  successions: {
    summary:
      'Los cambios que ordena una norma: distritos que se unen, se dividen, cambian de nombre, de código o de lugar superior. Una persona los propone y otra los decide. Ninguna dirección cambia sola: las afectadas quedan en una lista para revisarlas.',
  },
  postalZones: {
    summary: 'Los códigos postales de cada país y los lugares que cubre cada uno. Un código puede cubrir varios lugares.',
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
    summary:
      'Cada carga de la lista UN/LOCODE se revisa aquí antes de aplicarse: qué puertos llegan nuevos, cuáles cambian y cuáles se retiran. Nada cambia en Puertos hasta que alguien con permiso la aprueba.',
  },
  portInstitutions: {
    summary: 'Qué institución portuaria opera o administra cada puerto. La institución es un socio de negocio con el rol «Institución portuaria»; cada asociación une un puerto con una de ellas.',
  },
} as const satisfies Readonly<Record<string, PageHelpContent>>;

export type MdmHelpScreen = keyof typeof MDM_PAGE_HELP_ES;

export const MDM_PAGE_HELP: Readonly<Record<MdmHelpScreen, PageHelpContent>> = localized<Readonly<Record<MdmHelpScreen, PageHelpContent>>>({
  es: MDM_PAGE_HELP_ES,
  en: {
    configuration: {
      summary:
        "What MDM uses in this tenant: the communication node to its backend and the network simulation. Each section inherits from Studio, the tenant's general configuration, unless you set MDM's own here.",
    },
    connections: {
      summary:
        "This tenant's systems that consume MDM data, with a copy kept up to date or with the online API. Create the connection, choose its dataset and test the response: if it passes, it's ready to consume and you can monitor it.",
    },
    organizations: {
      summary:
        "The companies and people Organización works with —customers, suppliers, carriers, agents—, registered once for the whole suite. What each one does for Organización is shown by its roles, in its record. Search before registering a new one, so you don't duplicate it.",
    },
    tenants: {
      summary:
        'Each tenant is a company that uses the suite. It can be linked to a business partner, from which it takes its name, RUC and sites, or carry its own data. User management and the other systems receive it from here.',
    },
    roleTypes: {
      summary:
        "The parts a business partner can play for Organización: customer, carrier, consignee… They are assigned as roles in each business partner's record, and the other systems look up business partners by role.",
    },
    relationshipKinds: {
      summary:
        'The possible links between business partners —parent and subsidiary, agent acting for another…— and which role each end must have. An end without roles accepts any business partner; a change only applies to new relationships.',
    },
    identifierSchemes: {
      summary: 'The documents that identify a business partner in each country, such as the RUC or the RUT. When registering a business partner, only the countries and documents active here are offered.',
    },
    contactTypes: {
      summary: 'Why a person at a business partner is contacted: sales, operations, collections, customs… Each contact in the record has one of these types.',
    },
    businessUnits: {
      summary:
        "The group's lines of business, such as Warehousing or Transport. They are assigned to group companies in their record, with the systems each one uses; a deactivated unit is not assigned to anyone else.",
    },
    externalSystems: {
      summary:
        "The systems where our data also lives: the suite's, the group's (such as the ERP) and customers', with their instances and what they store. They are chosen when linking an external reference or assigning systems to a business unit.",
    },
    services: {
      summary:
        "The single catalog of the services Organización sells and buys, with their taxation. A service starts as a draft and another person approves its activation. Prices are not here: they are agreed in each customer's or supplier's rate.",
    },
    serviceCategories: {
      summary: 'They group services by what is provided, such as Customs or Storage. Each service has a category; deactivating one only prevents choosing it in new or edited services.',
    },
    unitsOfMeasure: {
      summary: 'How a service is counted: per container, per day, per ton… Each unit says whether it is metric or imperial, what it equals and its code for the invoice.',
    },
    countrySettings: {
      summary: 'The currency, time, format and units proposed in each country. They are for personalization, not for locating: places and addresses are in Geography. Each tenant chooses its own in the suite’s Studio.',
    },
    currencies: {
      summary: 'The ISO 4217 currencies, with their decimals. Each country chooses its own under “Regional settings”. Exchange rates are not here: they belong to each system.',
    },
    taxAffectationTypes: {
      summary: 'How VAT (IGV) applies to a service, by country (in Peru, SUNAT catalog 07). Each service chooses one in its taxation.',
    },
    detractionCodes: {
      summary:
        "Each country's detraction codes (in Peru, SUNAT catalog 54) that a service uses in its taxation. The rate changes by resolution from a given date; that is why each band has its own validity.",
    },
    operationTypes: {
      summary:
        'The regime is the legal or commercial framework of the operation, with its customs or commercial axis (e.g. “Definitive export”). The operation type is the specific operation ORG performs and SIL stores in the file (EXPO, IMPO…). Each type belongs to a regime and cannot be activated if its regime is inactive; that is why both are here, in tabs.',
    },
    containers: {
      summary: 'The container types, sizes and technologies the systems offer when registering cargo. A reefer type requires a technology in SIL.',
    },
    dangerousGoods: {
      summary:
        'The nine UN hazard classes that the IMDG Code applies to maritime transport, and their IMOs: the divisions or, if the class is not divided, the class itself. The systems only offer an active IMO whose class is also active.',
    },
    cargoTypes: {
      summary: 'They describe the cargo of a service request in SIL: the product type says what is moved and the shipment type, how; the transport mode is derived from the latter.',
    },
    siteLocations: {
      summary: 'Specific sites —warehouses, plants, yards, offices— with their address, point and identifiers. Each one is registered once and used by the establishments of several business partners.',
    },
    vessels: {
      summary: 'Vessels with their IMO number, flag and the shipping line that operates them. SIL and the other systems choose them from here.',
    },
    products: {
      summary: 'The products moved in operations, with their tariff subheading, product types and handling. If they are dangerous goods, they also carry their IMO and UN number.',
    },
    geography: {
      summary:
        'Countries and their territorial division —departments, provinces, districts…— with their official codes, such as the ubigeo. The addresses of business partners and ports are located in these places.',
    },
    successions: {
      summary:
        'The changes a legal act orders: districts that merge, split, or change their name, code or parent place. One person proposes them and another decides. No address changes on its own: the affected ones stay on a list for review.',
    },
    postalZones: {
      summary: 'The postal codes of each country and the places each one covers. One code can cover several places.',
    },
    codeSchemes: {
      summary: 'The code systems an authority uses to identify countries or places: ISO 3166, ubigeo, UN/LOCODE… Each official code of a place belongs to one of them.',
    },
    geoSources: {
      summary:
        'Where geographic data comes from and under which license. The license decides whether what comes from a source is marked “Internal use”: only a redistributable source, with its evidence, stops being marked.',
    },
    ports: {
      summary: 'Ports, airports and other trade locations, with their UN/LOCODE code. Most come from the official United Nations list through reviewed imports; missing ones are added by hand.',
    },
    portImports: {
      summary:
        'Each load of the UN/LOCODE list is reviewed here before it is applied: which ports are new, which change and which are withdrawn. Nothing changes in Ports until someone with permission approves it.',
    },
    portInstitutions: {
      summary: 'Which port institution operates or manages each port. The institution is a business partner with the “Port institution” role; each association links a port to one of them.',
    },
  },
});
