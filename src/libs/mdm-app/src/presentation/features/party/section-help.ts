import type { SectionHelpText } from '../../common/SectionHelp.tsx';

/** Ayuda de cada pestaña de la ficha de la organización (P-MDM-02): qué guarda y para qué sirve. */
export const PARTY_SECTION_HELP: Readonly<Record<'datos' | 'identificadores' | 'roles' | 'unidades-negocio' | 'establecimientos' | 'contactos' | 'relaciones' | 'referencias' | 'historial', SectionHelpText>> = {
  datos: {
    intro: 'La identidad básica de la organización: nombre legal, nombre comercial y tipo. Es la misma para todos los sistemas de la suite.',
    details: ['Los nombres se cambian con «Editar nombres», en el menú de la cabecera; el cambio queda en el Historial.', 'Suspender o archivar la organización también se hace desde ese menú.'],
  },
  identificadores: {
    intro: 'Los documentos oficiales que identifican a la organización, como el RUC o el DNI, o el documento tributario de su país.',
    details: [
      'Uno es el principal: es el que aparece en el listado de organizaciones.',
      'Un identificador que deja de valer se da por vencido con su fecha; no se borra, para no perder la trazabilidad.',
    ],
  },
  roles: {
    intro: 'Qué papel cumple la organización para Organización: cliente, proveedor, transportista, agente de aduanas, depositario, entre otros. Puede tener varios a la vez.',
    details: [
      'Los demás sistemas consultan las organizaciones por rol; por ejemplo, la lista de transportistas vigentes.',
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
    intro: 'Los locales de la organización —oficina principal, sucursales, plantas— con su dirección y su código de establecimiento tributario.',
    details: ['Un establecimiento se abre y se cierra con fecha; uno cerrado ya no se usa en operaciones nuevas.'],
  },
  contactos: {
    intro: 'Las personas con las que Organización trata en esta organización —comercial, operaciones, cobranza, aduanas— con su correo o su teléfono.',
    details: [
      'Cada tipo de contacto puede tener un principal; los tipos se administran en «Tipos de contacto», dentro de Configuración.',
      'Un contacto que deja de valer se desactiva; no se borra ni se reactiva: si la persona vuelve, se agrega de nuevo.',
    ],
  },
  relaciones: {
    intro: 'Los vínculos de esta organización con otras: matriz y filial, integrante de un grupo, o agente que actúa por cuenta de otra.',
    details: ['Cada relación tiene tipo, contraparte y vigencia. Terminarla le pone fecha de fin y conserva la historia.'],
  },
  referencias: {
    intro: 'Los códigos con los que esta organización existe en otros sistemas, como el ERP. Permiten que los sistemas la reconozcan sin duplicar sus datos.',
    details: ['Las vinculan el analista, el responsable de MDM o el integrador del ERP.', 'El estado de sincronización dice si el otro sistema ya tiene la organización al día.'],
  },
  historial: {
    intro: 'Todo lo que cambió en la organización: qué, quién y cuándo.',
    details: [],
  },
};
