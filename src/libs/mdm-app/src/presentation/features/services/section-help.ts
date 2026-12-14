import type { SectionHelpText } from '../../common/SectionHelp.tsx';
import type { ServiceTab } from '../../mdm-roots.ts';

/** Ayuda de cada pestaña de la ficha del servicio (P-SRV-02). */
export const SERVICE_SECTION_HELP: Readonly<Record<ServiceTab, SectionHelpText>> = {
  datos: {
    intro: 'Código, nombre, descripción para el comprobante, categoría, unidad de medida y vigencia del servicio.',
    details: ['Tras la activación, la unidad de medida y la fecha de inicio ya no se pueden cambiar.'],
  },
  usos: {
    intro: 'Si el servicio se vende (a clientes), se compra (a proveedores) o ambas cosas, y cómo tributa en cada caso.',
    details: [
      'La tributación de Perú usa los catálogos de SUNAT: tipo de afectación del IGV y, si corresponde, código de detracción.',
      'Un uso se puede bloquear sin tocar el otro; por ejemplo, dejar de comprar un servicio que se sigue vendiendo.',
    ],
  },
  unidades: {
    intro: 'Qué empresas del grupo y qué unidades de negocio ofrecen este servicio, en la venta y en la compra.',
    details: [
      'SIL solo muestra el servicio en las unidades asociadas a su uso. Una asociación cuenta mientras ella y la unidad en la empresa estén vigentes.',
      'Asociar y terminar exigen el permiso de aprobar servicios. Terminar no borra: la asociación queda como historia.',
    ],
  },
  referencias: {
    intro: 'Los códigos con los que este servicio existe en otros sistemas, como el ERP.',
    details: ['El estado de sincronización dice si el otro sistema ya tiene el servicio al día.'],
  },
  historial: {
    intro: 'Todo lo que cambió en el servicio: qué, quién y cuándo, incluidas las solicitudes y aprobaciones de activación.',
    details: [],
  },
};
