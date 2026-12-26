import type { ExternalObjectKind } from '@mdm/contracts';
import { localized } from '@suite/ui';
import type { ChoiceField } from '../../domain/reference-form.ts';

/**
 * Microcopy del selector encadenado Sistema → Instancia → Tipo de objeto (G-564): lo comparten «Vincular referencia
 * externa» de la organización (D-MDM-07) y de la hoja de servicio (S-23). Propuesta sin validar con usuarios (SU-MDM-15).
 */
export const EXTERNAL_KEY_TEXTS = localized({
  es: {
    systemCode: 'Sistema',
    systemCodeHelp: 'El sistema donde está registrado el objeto, del catálogo de sistemas externos.',
    systemEmpty: 'Elige un sistema',
    systemInstance: 'Instancia',
    systemInstanceHelp: 'El entorno o la instalación del sistema.',
    systemInstanceEmpty: 'Elige una instancia',
    externalObjectType: 'Tipo de objeto',
    /** Qué es el objeto en ese sistema, según lo que se vincula; el catálogo ya filtra los que se aplican (0.13.0). */
    externalObjectTypeHelp: {
      PARTY: 'Qué es el socio de negocio en ese sistema. Solo se ofrecen los tipos que el catálogo reserva para socios de negocio.',
      PARTY_ROLE: 'Qué es el rol en ese sistema, por ejemplo su ficha de cliente en una empresa. Solo se ofrecen los tipos que el catálogo reserva para roles.',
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
  },
  en: {
    systemCode: 'System',
    systemCodeHelp: 'The system where the object is registered, from the external systems catalog.',
    systemEmpty: 'Choose a system',
    systemInstance: 'Instance',
    systemInstanceHelp: 'The environment or installation of the system.',
    systemInstanceEmpty: 'Choose an instance',
    externalObjectType: 'Object type',
    externalObjectTypeHelp: {
      PARTY: 'What the business partner is in that system. Only the types the catalog reserves for business partners are offered.',
      PARTY_ROLE: 'What the role is in that system, for example its customer record in a company. Only the types the catalog reserves for roles are offered.',
      ESTABLISHMENT: 'What the site is in that system. Only the types the catalog reserves for sites are offered.',
      SERVICE: 'What the service is in that system. Only the types the catalog reserves for services are offered.',
    },
    externalObjectTypeEmpty: 'Choose an object type',
    noInstances: 'This system has no instances: there is nothing to choose.',
    loading: 'the external systems catalog',
    noSystems: 'There are no active external systems. Ask the catalog administrator to add or reactivate one.',
    option: (name: string, code: string) => `${name} (${code})`,
    required: {
      systemCode: 'Choose the system.',
      systemInstance: 'Choose the instance.',
      externalObjectType: 'Choose the object type.',
    },
  },
});
