import { localized } from '@suite/ui';
import type { SectionHelpText } from '../../common/SectionHelp.tsx';
import type { ServiceTab } from '../../mdm-roots.ts';

/** Ayuda de cada pestaña de la ficha del servicio (P-SRV-02). */
export const SERVICE_SECTION_HELP = localized<Readonly<Record<ServiceTab, SectionHelpText>>>({
  es: {
    details: {
      intro: 'Código, nombre, descripción para el comprobante, categoría, unidad de medida y vigencia del servicio.',
      details: ['Tras la activación, la unidad de medida y la fecha de inicio ya no se pueden cambiar.'],
    },
    usages: {
      intro: 'Si el servicio se vende (a clientes), se compra (a proveedores) o ambas cosas, y cómo tributa en cada caso.',
      details: [
        'Cada país tributa con su propio catálogo: tipo de afectación y, donde existe, código de detracción. Los de Perú son los de SUNAT.',
        'Un uso se puede bloquear sin tocar el otro; por ejemplo, dejar de comprar un servicio que se sigue vendiendo.',
      ],
    },
    'business-units': {
      intro: 'Qué empresas del grupo y qué unidades de negocio ofrecen este servicio, en la venta y en la compra.',
      details: [
        'SIL solo muestra el servicio en las unidades asociadas a su uso. Una asociación cuenta mientras ella y la unidad en la empresa estén vigentes.',
        'Asociar y terminar exigen el permiso de aprobar servicios. Terminar no borra: la asociación queda como historia.',
      ],
    },
    references: {
      intro: 'Los códigos con los que este servicio existe en otros sistemas, como el ERP.',
      details: ['El estado de sincronización dice si el otro sistema ya tiene el servicio al día.'],
    },
    history: {
      intro: 'Todo lo que cambió en el servicio: qué, quién y cuándo, incluidas las solicitudes y aprobaciones de activación.',
      details: [],
    },
  },
  en: {
    details: {
      intro: 'Code, name, invoice description, category, unit of measure and validity of the service.',
      details: ['After activation, the unit of measure and start date can no longer be changed.'],
    },
    usages: {
      intro: 'Whether the service is sold (to customers), purchased (from suppliers) or both, and how it is taxed in each case.',
      details: [
        'Each country is taxed with its own catalog: tax category and, where it exists, detraction code. The ones for Peru are SUNAT’s.',
        'One usage can be blocked without touching the other; for example, to stop purchasing a service that is still sold.',
      ],
    },
    'business-units': {
      intro: 'Which group companies and business units offer this service, for sale and for purchase.',
      details: [
        'SIL only shows the service in the units assigned to its usage. An assignment counts while both it and the unit in the company are current.',
        'Assigning and ending require permission to approve services. Ending doesn’t delete: the assignment stays as history.',
      ],
    },
    references: {
      intro: 'The codes this service has in other systems, such as the ERP.',
      details: ['The sync status tells whether the other system already has the service up to date.'],
    },
    history: {
      intro: 'Everything that changed in the service: what, who and when, including activation requests and approvals.',
      details: [],
    },
  },
});
