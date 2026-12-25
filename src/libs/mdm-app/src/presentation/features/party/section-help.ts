import { localized } from '@suite/ui';
import type { SectionHelpText } from '../../common/SectionHelp.tsx';

/** Ayuda de cada pestaña de la ficha de la organización (P-MDM-02): qué guarda y para qué sirve. */
export const PARTY_SECTION_HELP = localized<Readonly<Record<'datos' | 'identificadores' | 'roles' | 'unidades-negocio' | 'establecimientos' | 'contactos' | 'relaciones' | 'referencias' | 'historial', SectionHelpText>>>({
  es: {
    datos: {
      intro: 'La identidad básica del socio de negocio: nombre legal, nombre comercial y tipo. Es la misma para todos los sistemas de la suite.',
      details: ['Los nombres se cambian con «Editar nombres», en el menú de la cabecera; el cambio queda en el Historial.', 'Suspender o archivar el socio de negocio también se hace desde ese menú.'],
    },
    identificadores: {
      intro: 'Los documentos oficiales que identifican al socio de negocio, como el RUC o el DNI, o el documento tributario de su país.',
      details: [
        'Uno es el principal: es el que aparece en el listado de socios de negocio.',
        'Un identificador que deja de valer se da por vencido con su fecha; no se borra, para no perder la trazabilidad.',
      ],
    },
    roles: {
      intro: 'Qué papel cumple el socio de negocio para Organización: cliente, proveedor, transportista, agente de aduanas, depositario, entre otros. Puede tener varios a la vez.',
      details: [
        'Los demás sistemas consultan los socios de negocio por rol; por ejemplo, la lista de transportistas vigentes.',
        'Cada rol tiene su vigencia. Los terminados o vencidos se ven con «Mostrar históricos».',
      ],
    },
    'unidades-negocio': {
      intro: 'Las líneas de negocio del grupo con las que opera esta empresa —Depósito, Contenedores vacíos, Transportes…— y los sistemas que usa en cada una.',
      details: [
        'Solo las tienen las empresas del grupo. Las unidades se administran en «Unidades de negocio», dentro de Configuración; los sistemas, en «Sistemas».',
        'Cada unidad tiene su vigencia, dentro de la del rol Empresa del grupo. Terminarla conserva su historia y la de sus sistemas; si termina el rol, terminan con él.',
      ],
    },
    establecimientos: {
      intro: 'Los locales del socio de negocio —oficina principal, sucursales, plantas— con su dirección y su código de establecimiento tributario.',
      details: ['Un establecimiento se abre y se cierra con fecha; uno cerrado ya no se usa en operaciones nuevas.'],
    },
    contactos: {
      intro: 'Las personas con las que Organización trata en este socio de negocio —comercial, operaciones, cobranza, aduanas— con su correo o su teléfono.',
      details: [
        'Cada tipo de contacto puede tener un principal; los tipos se administran en «Tipos de contacto», dentro de Configuración.',
        'Un contacto que deja de valer se desactiva; no se borra ni se reactiva: si la persona vuelve, se agrega de nuevo.',
      ],
    },
    relaciones: {
      intro: 'Los vínculos de este socio de negocio con otros: matriz y filial, integrante de un grupo, o agente que actúa por cuenta de otro.',
      details: ['Cada relación tiene tipo, contraparte y vigencia. Terminarla le pone fecha de fin y conserva la historia.'],
    },
    referencias: {
      intro: 'Los códigos con los que este socio de negocio existe en otros sistemas, como el ERP. Permiten que los sistemas lo reconozcan sin duplicar sus datos.',
      details: ['Las vinculan el analista, el responsable de MDM o el integrador del ERP.', 'El estado de sincronización dice si el otro sistema ya tiene el socio de negocio al día.'],
    },
    historial: {
      intro: 'Todo lo que cambió en el socio de negocio: qué, quién y cuándo.',
      details: [],
    },
  },
  en: {
    datos: {
      intro: "The business partner's basic identity: legal name, trade name and type. It's the same for every system in the suite.",
      details: ['Names are changed with «Edit names», in the header menu; the change is recorded in the History.', 'Suspending or archiving the business partner is also done from that menu.'],
    },
    identificadores: {
      intro: "The official documents that identify the business partner, such as the RUC or DNI, or its country's tax document.",
      details: [
        "One is the primary: it's the one shown in the business partners list.",
        "An identifier that stops being valid is expired with its date; it isn't deleted, to keep traceability.",
      ],
    },
    roles: {
      intro: 'The role the business partner plays for Organización: customer, supplier, carrier, customs broker, depot, among others. It can have several at once.',
      details: [
        'Other systems look up business partners by role; for example, the list of current carriers.',
        'Each role has its own validity. Terminated or expired roles are shown with «Show past roles».',
      ],
    },
    'unidades-negocio': {
      intro: "The group's business lines this company operates —Depot, Empty containers, Transport…— and the systems it uses in each one.",
      details: [
        'Only group companies have them. Units are managed in «Business units», under Settings; systems, in «Systems».',
        'Each unit has its own validity, within that of the Group company role. Ending it keeps its history and that of its systems; if the role ends, they end with it.',
      ],
    },
    establecimientos: {
      intro: "The business partner's premises —head office, branches, plants— with their address and tax establishment code.",
      details: ['An establishment is opened and closed with a date; a closed one is no longer used in new operations.'],
    },
    contactos: {
      intro: 'The people Organización deals with at this business partner —sales, operations, collections, customs— with their email or phone.',
      details: [
        'Each contact type can have a primary; types are managed in «Contact types», under Settings.',
        "A contact that is no longer valid is deactivated; it isn't deleted or reactivated: if the person comes back, they're added again.",
      ],
    },
    relaciones: {
      intro: "This business partner's links with others: parent and subsidiary, member of a group, or agent acting on behalf of another.",
      details: ['Each relationship has a type, counterparty and validity. Ending it sets an end date and keeps the history.'],
    },
    referencias: {
      intro: 'The codes this business partner has in other systems, such as the ERP. They let systems recognize it without duplicating its data.',
      details: ['They are linked by the analyst, the MDM owner or the ERP integrator.', 'The sync status tells whether the other system has the business partner up to date.'],
    },
    historial: {
      intro: 'Everything that changed in the business partner: what, who and when.',
      details: [],
    },
  },
});
