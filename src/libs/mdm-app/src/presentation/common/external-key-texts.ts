import type { ExternalObjectKind } from '@mdm/contracts';
import type { ChoiceField } from '../../domain/reference-form.ts';

/**
 * Microcopy del selector encadenado Sistema → Instancia → Tipo de objeto (G-564): lo comparten «Vincular referencia
 * externa» de la organización (D-MDM-07) y de la hoja de servicio (S-23). Propuesta sin validar con usuarios (SU-MDM-15).
 */
export const EXTERNAL_KEY_TEXTS = {
  systemCode: 'Sistema',
  systemCodeHelp: 'El sistema donde está registrado el objeto, del catálogo de sistemas externos.',
  systemEmpty: 'Elige un sistema',
  systemInstance: 'Instancia',
  systemInstanceHelp: 'El entorno o la instalación del sistema.',
  systemInstanceEmpty: 'Elige una instancia',
  externalObjectType: 'Tipo de objeto',
  /** Qué es el objeto en ese sistema, según lo que se vincula; el catálogo ya filtra los que se aplican (0.13.0). */
  externalObjectTypeHelp: {
    PARTY: 'Qué es la organización en ese sistema. Solo se ofrecen los tipos que el catálogo reserva para organizaciones.',
    ESTABLISHMENT: 'Qué es la sede en ese sistema. Solo se ofrecen los tipos que el catálogo reserva para sedes.',
    SERVICE: 'Qué es el servicio en ese sistema. Solo se ofrecen los tipos que el catálogo reserva para servicios.',
  } satisfies Record<ExternalObjectKind, string>,
  externalObjectTypeEmpty: 'Elige un tipo de objeto',
  noInstances: 'Este sistema no tiene instancias: no hay nada que elegir.',
  loading: 'el catálogo de sistemas externos',
  noSystems: 'No hay sistemas externos activos. Pide a quien administra el catálogo que dé de alta o reactive uno.',
  /** «Producción (PROD)»: el nombre en español y el código con el que se guarda. */
  option: (name: string, code: string) => `${name} (${code})`,
  required: {
    systemCode: 'Elige el sistema.',
    systemInstance: 'Elige la instancia.',
    externalObjectType: 'Elige el tipo de objeto.',
  } satisfies Record<ChoiceField, string>,
} as const;
