import { array, dictionary, integer, isRecord, oneOf, text, uuid } from './parse.ts';
import { parseDangerousGoodsImportResult, type DangerousGoodsImportResult } from './dangerous-goods-imports.ts';
import { parsePortInstitutionImportReport, type PortInstitutionImportReport } from './port-institutions.ts';
import { USAGE_KINDS, type UsageKind } from './services.ts';

/**
 * Errores del contrato (API-MDM-002 §6 y §7): Problem Details (RFC 9457) con la extensión `code`. Cada `code`
 * va ligado a un único estado HTTP; un Problem Details cuyo par estado-código no está en el contrato se
 * descarta como respuesta inválida. El `code` y el `instance` se registran, no se muestran (UX-MDM-001 §6).
 */

/** `409`: choca con el estado actual o con otro dato. */
export const CONFLICT_CODES = [
  'party.code_not_unique',
  'party.archived',
  'party.merged',
  'party.already_active',
  'party.already_suspended',
  'party.not_active',
  'party.identifier.duplicate',
  'party.identifier.primary_exists',
  'party.identifier.primary_required',
  'party.identifier.fiscal_required',
  'party.identifier.already_expired',
  'party.role.fiscal_identifier_required',
  'party.role.overlap',
  'party.role.already_active',
  'party.role.already_suspended',
  'party.role.terminated',
  // 0.33.0 (D-074)
  'party.classification.overlap',
  'party.classification.already_ended',
  'establishment.code_not_unique',
  'establishment.principal_exists',
  'establishment.purpose_default_exists',
  'establishment.already_active',
  'establishment.already_inactive',
  'establishment.closed',
  // Ubicaciones (API-MDM-007).
  'location.code_not_unique',
  'location.already_active',
  'location.already_inactive',
  'location.identifier.duplicate',
  'location.identifier.already_ended',
  // 0.9.0 (O9): el informe que se revisó ya no es el vigente; se vuelve a pedir y se confirma de nuevo.
  'establishment.place_link_report_changed',
  'party_relationship.party_not_active',
  'party_relationship.overlap',
  'party_relationship.already_ended',
  'external_reference.target_not_active',
  'external_reference.key_duplicate',
  'external_reference.already_unlinked',
  'party_role_type.code_duplicate',
  'party_role_type.already_active',
  'party_role_type.already_inactive',
  'party_role_type.inactive',
  // Catálogo de sistemas externos (0.6.0, G-564).
  'external_system.code_duplicate',
  // 0.29.0 (G-1467): dos instancias o dos tipos de objeto con el mismo código son un duplicado (antes `422`).
  'external_system.instance_duplicate',
  'external_system.object_type_duplicate',
  'external_system.already_active',
  'external_system.already_inactive',
  // Catálogo de esquemas de identificador (0.7.0, C-14 a C-17).
  'identifier_scheme.code_duplicate',
  'identifier_scheme.already_active',
  'identifier_scheme.already_inactive',
  'identifier_scheme.in_use',
  // Contactos de la organización y su catálogo (0.20.0, P-27 a P-29 y C-20 a C-23; ADR-0294).
  'party_contact.type_inactive',
  'party_contact.establishment_closed',
  'party_contact.primary_exists',
  'party_contact.inactive',
  'party_contact.already_inactive',
  'contact_type.code_duplicate',
  'contact_type.already_active',
  'contact_type.already_inactive',
  // Lugares y zonas de llenado del establecimiento (F-03 a F-11, PROP-MDM-005 §4.5, D-961).
  'filling_site.code_not_unique',
  'filling_site.establishment_closed',
  'filling_site.already_active',
  'filling_site.already_inactive',
  'filling_site.closed',
  'filling_zone.code_not_unique',
  'filling_zone.already_active',
  'filling_zone.already_inactive',
  // Unidades de negocio (PROP-MDM-006 §5.5, `organizacion_arch#ADR-0295`): catálogo C-28 a C-31 y asignaciones BU-03 a BU-05.
  'business_unit.code_duplicate',
  'business_unit.already_active',
  'business_unit.already_inactive',
  'party_business_unit.role_required',
  'party_business_unit.overlap',
  'party_business_unit.ended',
  // Regla de roles de los tipos de relación (0.21.0, C-24).
  'relationship_kind.role_type_inactive',
  'relationship_kind.role_in_use',
  'geo.place.already_active',
  'geo.place.already_inactive',
  'geo.place.has_children',
  'geo.place.historical',
  'geo.place.parent_inactive',
  // Alta de una localidad con el nombre de un hermano no histórico (API-MDM-003 0.14.0, D-1044).
  'geo.place.name_duplicate',
  'geo.country.level_in_use',
  'geo.country.schema_not_declared',
  // Catálogo de esquemas de código y fuentes (API-MDM-003); las sucesiones, zonas postales e importaciones son de F3b.
  'geo.scheme.code_duplicate',
  'geo.scheme.in_use',
  'geo.scheme.already_active',
  'geo.scheme.already_inactive',
  'geo.source.code_duplicate',
  'geo.code.duplicate',
  'geo.code.current_exists',
  'geo.code.canonical_required',
  'geo.code.already_expired',
  'geo.code.ambiguous',
  'geo.name.duplicate',
  'geo.name.already_expired',
  'geo.name.official_not_expirable',
  // Sucesiones y zonas postales (0.20.0, D-079).
  'geo.succession.pending_review',
  'geo.succession.successor_not_active',
  'geo.succession.already_decided',
  'geo.succession.same_actor',
  'geo.succession.not_approved',
  'geo.succession.participant_not_failed',
  'geo.address_review.already_resolved',
  'geo.postal_zone.code_duplicate',
  'geo.postal_zone.already_expired',
  'geo.correspondence.duplicate',
  'geo.correspondence.already_expired',
  // Importaciones de catálogos oficiales (§3.8): la de UN/LOCODE es la primera que tiene pantalla (UX-MDM-005).
  'geo.import.duplicate_file',
  'geo.import.not_ready',
  'geo.import.not_reviewed',
  'geo.import.stale',
  'geo.import.already_decided',
  'geo.import.same_actor',
  // Maestro de servicios (API-MDM-004 §6.1). Los `external_reference.*` se comparten con Party.
  'service.code_not_unique',
  'service.category_inactive',
  'service.unit_of_measure_inactive',
  'service.additional_data_profile_inactive',
  'service.unit_of_measure_locked',
  'service.valid_from_locked',
  'service.not_draft',
  'service.not_active',
  'service.not_blocked',
  'service.discontinued',
  'service.discarded',
  'service.activation.pending',
  'service.activation.not_requested',
  'service.activation.requirements_unmet',
  'service.usage.duplicate',
  'service.usage.last_one',
  'service.usage.was_activated',
  'service.usage.already_blocked',
  'service.usage.not_blocked',
  'service.usage.supplier_role_type_inactive',
  'service.tax_treatment.affectation_inactive',
  'service.tax_treatment.detraction_inactive',
  'service.tax_treatment.overlap',
  'service.tax_treatment.already_ended',
  'service.tax_treatment.last_current',
  // Asociación del uso con empresa y unidad (API-MDM-004 0.12.0, `organizacion_arch#ADR-0296` D1).
  'service.usage_assignment.business_unit_inactive',
  'service.usage_assignment.overlap',
  'service.usage_assignment.already_ended',
  // Monedas (API-MDM-006, RS-05 a RS-08).
  'currency.code_not_unique',
  'currency.numeric_code_not_unique',
  'currency.in_use',
  'currency.already_active',
  'currency.already_inactive',
  // Categorías de servicio y unidades de medida (SC-07 a SC-15, PROPUESTA del 2026-11-04): el patrón de los catálogos
  // administrables (alta en `Inactive`, código inmutable, activar y desactivar).
  'service_category.code_not_unique',
  'service_category.already_active',
  'service_category.already_inactive',
  'unit_of_measure.code_not_unique',
  'unit_of_measure.already_active',
  'unit_of_measure.already_inactive',
  // Catálogos tributarios (API-MDM-004 0.10.0 §3.10).
  'tax_affectation_type.code_not_unique',
  'tax_affectation_type.official_code_not_unique',
  'tax_affectation_type.already_active',
  'tax_affectation_type.already_inactive',
  'tax_affectation_type.already_verified',
  'detraction_code.code_not_unique',
  'detraction_code.official_code_not_unique',
  'detraction_code.already_active',
  'detraction_code.already_inactive',
  'detraction_code.already_verified',
  // Catálogos de operación logística (API-MDM-005 0.2.0 §5).
  'logistics.code_not_unique',
  'logistics.regime_inactive',
  'logistics.regime_has_active_types',
  'logistics.already_active',
  'logistics.already_inactive',
  // Catálogos de contenedor (API-MDM-005 0.3.0 §3.3 y §3.4, _propuesta_): la marca y los pies, fijos tras activarse.
  'logistics.container_type.reefer_locked',
  'logistics.container_size.feet_locked',
  // Clases IMO (API-MDM-005 0.6.0 §3.7 y §3.8, _propuesta_): activar un IMO con su categoría inactiva y desactivar una
  // categoría que conserva IMO activos.
  'logistics.dangerous_goods_class_inactive',
  'logistics.dangerous_goods_class_in_use',
  // §3.9: el libro o el catálogo cambiaron desde la previsualización; no se escribió nada.
  'logistics.dangerous_goods_import.preview_stale',
  // Asociaciones puerto ↔ institución portuaria (PROP-MDM-008 §3.3, INV-PI-02, -04, -05 y -08).
  'logistics.port_institution.port_inactive',
  'logistics.port_institution.institution_not_eligible',
  'logistics.port_institution.duplicate',
  'logistics.port_institution.gisis_not_unique',
  // API-MDM-005 0.8.0 §3.12 (organizacion_arch#ADR-0301): IMO de otra nave; naviera sin SHIPPING_LINE vigente al asignarla o reactivar.
  'logistics.vessel.imo_not_unique',
  'logistics.vessel.shipping_line_not_eligible',
] as const;
export type ConflictCode = (typeof CONFLICT_CODES)[number];

/** `422`: el valor no es admisible (lo decide un catálogo o una regla sin estado). */
export const UNPROCESSABLE_CODES = [
  // ADR-0283 D4 (G-219): errores semánticos de una consulta. Antes de G-219, `limit` fuera de rango era 400.
  'validation.filter_required',
  'validation.range_exceeded',
  'validation.limit_out_of_range',
  'party.person_not_supported',
  // 0.37.1 (D-094): mdm-api aún no guarda la ubicación del propio socio.
  'party.location_not_supported',
  'party.identifier.scheme_unknown',
  'party.identifier.scheme_not_allowed',
  'party.identifier.invalid_format',
  'party.identifier.check_digit_invalid',
  'party.role.type_unknown',
  'party.role.type_not_allowed',
  // 0.33.0 (D-074)
  'party.role.company_invalid',
  'party.role.company_not_allowed',
  'party.classification.scheme_unknown',
  'party.classification.value_unknown',
  'establishment.kind_unknown',
  'establishment.kind_not_supported',
  // 0.35.0 (ADR-MDM-003): la ubicación de un establecimiento.
  'establishment.location_not_found',
  'establishment.location_not_usable',
  'establishment.location_without_address',
  'establishment.location_required',
  // 0.36.0 (D-080): la empresa del tenant.
  'tenant_company.party_not_found',
  'tenant_company.party_not_eligible',
  // Ubicaciones (API-MDM-007).
  'location.type_unknown',
  'location.parent_not_found',
  'location.parent_cycle',
  'location.country_immutable',
  'location.address_cannot_be_removed',
  'location.point_source_not_storable',
  'party_relationship.self_reference',
  'party_relationship.kind_unknown',
  'party_relationship.party_not_found',
  // Una relación que cerraría un ciclo en la jerarquía (p. ej. matriz de su propia matriz).
  'party_relationship.cycle',
  // 0.8.0 (G-790): un extremo no tiene (role_required) o no tiene vigente (role_not_current) un rol que el tipo exige.
  'party_relationship.role_required',
  'party_relationship.role_not_current',
  'external_reference.target_not_found',
  'party_role_type.code_invalid',
  'party_role_type.edifact_invalid',
  // Catálogo de sistemas externos (0.6.0, G-564): regla única de la referencia externa (X-02 y S-23) y administración.
  'external_reference.system_unknown',
  'external_reference.system_inactive',
  'external_reference.instance_required',
  'external_reference.instance_unknown',
  'external_reference.instance_inactive',
  'external_reference.object_type_unknown',
  'external_reference.object_type_inactive',
  // 0.13.0 (G-763): el tipo de objeto del catálogo no se aplica al objeto que se vincula.
  'external_reference.object_type_not_applicable',
  'external_system.code_invalid',
  'external_system.instance_code_invalid',
  'external_system.object_type_code_invalid',
  'external_system.entry_removed',
  // 0.13.0 (G-770, G-763): un sistema activo exige un tipo de objeto activo; `appliesTo` con un valor desconocido.
  'external_system.object_type_required',
  'external_system.applies_to_invalid',
  // PROP-MDM-001 O-2 (opción A) y O-3, aprobadas por PROP-MDM-006 DA-18: `INTERNAL` solo con una sigla de la suite, y
  // un sistema que no admite referencias no es destino de X-02 ni de S-23.
  'external_system.internal_code_unknown',
  'external_reference.system_not_referenceable',
  // Catálogo de esquemas de identificador (0.7.0, C-14 a C-17).
  'identifier_scheme.code_invalid',
  'identifier_scheme.country_unknown',
  'identifier_scheme.pattern_invalid',
  'identifier_scheme.length_invalid',
  'identifier_scheme.example_invalid',
  // Contactos de la organización y su catálogo (0.20.0, P-27, P-28 y C-20; ADR-0294).
  'party_contact.party_type_not_allowed',
  'party_contact.type_unknown',
  'party_contact.establishment_not_found',
  'contact_type.code_invalid',
  // Lugares y zonas de llenado (F-03, F-04, F-08 y F-09, PROP-MDM-005 §4.5).
  'filling_site.kind_not_supported',
  // 0.35.0 (ADR-MDM-003): la ubicación registrada del lugar.
  'filling_site.location_not_found',
  'filling_site.location_not_usable',
  // IMO admitidos del lugar (API-MDM-002 0.26.0 §5.10): lista sin la marca, IMO inexistente o inactivo al añadirlo.
  'filling_site.dangerous_goods_not_accepted',
  'filling_site.dangerous_goods_unknown',
  'filling_site.dangerous_goods_inactive',
  'filling_zone.capacity_exceeds_site',
  // Unidades de negocio (PROP-MDM-006 §5.5): `INV-PTY-29`, `INV-PTY-31` e `INV-PTY-33`.
  'business_unit.code_invalid',
  'party_business_unit.business_unit_unknown',
  'party_business_unit.business_unit_inactive',
  'party_business_unit.system_unknown',
  'party_business_unit.system_inactive',
  'party_business_unit.system_not_assignable',
  'party_business_unit.system_instance_unknown',
  'party_business_unit.system_instance_inactive',
  'party_business_unit.system_duplicate',
  'party_business_unit.system_date_outside_assignment',
  'party_business_unit.validity_outside_role',
  // Regla de roles de los tipos de relación (0.21.0, C-24).
  'relationship_kind.role_type_unknown',
  'relationship_kind.end_rule_required',
  // API-MDM-002 0.5.0 §5.5 (D-074): enlace de la dirección con un lugar de geografía.
  // El país de la dirección no figura en Geografía (G-759).
  'address.country_unknown',
  'address.geo_place.not_found',
  'address.geo_place.not_active',
  'address.geo_place.not_address_level',
  'address.geo_place.country_mismatch',
  'address.geo_place.required',
  'address.geo_place.text_mismatch',
  'geo.place.parent_not_found',
  'geo.place.parent_level_invalid',
  'geo.place.type_not_supported',
  'geo.place.cycle',
  'geo.country.level_order_invalid',
  'geo.scheme.unknown',
  'geo.scheme.code_invalid',
  'geo.scheme.country_unknown',
  // Esquema del sistema MDM-INTERNAL (API-MDM-003 0.14.0, D-1044): SC-04 a SC-06 no lo cambian.
  'geo.scheme.system_managed',
  'geo.source.evidence_required',
  'geo.scheme.not_applicable',
  'geo.code.invalid_format',
  'geo.code.country_mismatch',
  'geo.code.hierarchy_mismatch',
  'geo.correspondence.code_unknown',
  'geo.correspondence.self_reference',
  'geo.trade_location.function_deprecated',
  'geo.trade_location.not_trade_location',
  'geo.source.unknown',
  'geo.import.file_unsupported',
  'geo.import.diff_not_found',
  'geo.name.official_not_in_language',
  'geo.place.type_not_supported',
  'geo.succession.participants_invalid',
  'geo.address_review.target_invalid',
  'geo.postal_zone.not_used_by_country',
  'geo.postal_zone.invalid_format',
  'geo.postal_zone.place_country_mismatch',
  'geo.postal_zone.place_unknown',
  'service.code_invalid',
  'service.category_unknown',
  'service.unit_of_measure_unknown',
  'service.additional_data_profile_unknown',
  'service.usage.supplier_role_only_purchase',
  'service.usage.supplier_role_type_unknown',
  'service.tax_treatment.country_unsupported',
  'service.tax_treatment.affectation_unknown',
  'service.tax_treatment.detraction_unknown',
  // Asociación del uso con empresa y unidad (API-MDM-004 0.12.0, D1.2): `type` estable `/problems/<code en kebab>`.
  'service.usage_assignment.party_unknown',
  'service.usage_assignment.business_unit_unknown',
  'service.usage_assignment.business_unit_not_assigned',
  'service.usage_assignment.establishment_unknown',
  'service.usage_assignment.establishment_inactive',
  // Categorías de servicio y unidades de medida (SC-07 a SC-15, PROPUESTA del 2026-11-04).
  'service_category.code_invalid',
  'service_category.code_immutable',
  'unit_of_measure.code_invalid',
  'unit_of_measure.code_immutable',
  'unit_of_measure.not_convertible',
  'unit_of_measure.reference_mismatch',
  // Catálogos tributarios (API-MDM-004 0.10.0 §3.10).
  'tax_affectation_type.code_invalid',
  'tax_affectation_type.official_code_invalid',
  'tax_affectation_type.code_immutable',
  'detraction_code.code_invalid',
  'detraction_code.official_code_invalid',
  'detraction_code.code_immutable',
  'detraction_code.rate_invalid',
  'detraction_code.rates_overlap',
  // Catálogos de operación logística (API-MDM-005 0.2.0 §5).
  'logistics.code_invalid',
  'logistics.code_immutable',
  'logistics.regime_unknown',
  'logistics.country_unknown',
  // API-MDM-005 0.7.0 §3.11 (propuesta): la modalidad del tipo de embarque no es una de las ocho.
  'logistics.shipment_type.modality_invalid',
  // API-MDM-005 0.3.0 §3.4 y §5: valor fuera de rango (los pies del tamaño, de 10 a 60), con el campo en `errors`.
  'validation.out_of_range',
  // Clases IMO (API-MDM-005 0.6.0 §3.8): la categoría no existe, el código no empieza por ella o no tiene su forma.
  'logistics.dangerous_goods_class_unknown',
  'logistics.dangerous_goods_division.class_mismatch',
  'logistics.dangerous_goods_division.shape_mismatch',
  // §3.9: libro ausente, sin firma .xlsx, sin la hoja o la cabecera, o fuera de los límites (con `detail`).
  'logistics.dangerous_goods_import.file_invalid',
  // Asociaciones puerto ↔ institución portuaria (PROP-MDM-008 §3.3 y §4.3): INV-PI-01, -03, -06 y -08, y la carga con errores.
  'logistics.port_institution.port_unknown',
  // API-MDM-005 0.8.0 §3.12 y §3.13: reglas de la nave y del producto.
  'logistics.vessel.imo_invalid',
  'logistics.vessel.imo_immutable',
  'logistics.vessel.flag_unknown',
  'logistics.vessel.shipping_line_unknown',
  'logistics.vessel.call_sign_invalid',
  'logistics.vessel.mmsi_invalid',
  'logistics.product.hs_code_invalid',
  'logistics.product.product_types_invalid',
  'logistics.product.product_type_unknown',
  'logistics.product.product_type_inactive',
  'logistics.product.temperature_invalid',
  'logistics.product.dangerous_goods_division_unknown',
  'logistics.product.dangerous_goods_division_inactive',
  'logistics.product.un_number_invalid',
  'logistics.product.unit_unknown',
  'logistics.product.unit_inactive',
  'logistics.product.weight_invalid',
  'logistics.product.volume_invalid',
  'logistics.port_institution.institution_unknown',
  'logistics.port_institution.code_port_mismatch',
  'logistics.port_institution.gisis_invalid',
  'logistics.port_institution.gisis_port_mismatch',
  'logistics.port_institution.import_invalid',
  // §3.9 (D-1070): DI-03 no aplicó nada (todo o nada); el informe por fila viaja en `report`.
  'logistics.dangerous_goods_import.import_invalid',
] as const;
export type UnprocessableCode = (typeof UNPROCESSABLE_CODES)[number];

/** `400`. */
export const BAD_REQUEST_CODES = [
  'validation.failed',
  'validation.identifier_filter_incomplete',
  'validation.search_too_broad',
  'request.malformed',
  // API-MDM-004 §6.1.
  'validation.reason_required',
  'validation.valid_to_before_valid_from',
  'validation.cursor_invalid',
  'validation.filter_combination_invalid',
  'validation.include_invalid',
  // PI-07 (PROP-MDM-008 §4.3): más de 1000 filas de datos.
  'validation.too_many_rows',
] as const;
export type BadRequestCode = (typeof BAD_REQUEST_CODES)[number];

/** Códigos transversales con un estado fijo, heredados del contrato de Tenant. */
const SINGLE_STATUS_CODES = {
  'auth.unauthenticated': 401,
  'auth.user_required': 401,
  'auth.forbidden': 403,
  'common.not_found': 404,
  'request.method_not_allowed': 405,
  'precondition.failed': 412,
  // El archivo de una importación supera el máximo propuesto (API-MDM-003 §3.8).
  'request.payload_too_large': 413,
  'request.unsupported_media_type': 415,
  'precondition.required': 428,
  'server.unexpected_error': 500,
  // Geocodificación (API-MDM-007 0.2.0, ADR-MDM-004): sin ella el punto se escribe a mano.
  'geocoding.not_configured': 503,
  'geocoding.unavailable': 503,
  // Mientras MDM borra los datos del tenant no lo atiende (D-127). Con su código, la lectura no se repite sola.
  'tenant.data_erasure_in_progress': 503,
  // Otra escritura sobre los mismos datos no terminó a tiempo: no se guardó nada y puede repetirse (D-130).
  'server.busy': 503,
} as const;
type SingleStatusCodes = typeof SINGLE_STATUS_CODES;
export type TransversalCode = keyof SingleStatusCodes;

interface ProblemBase {
  readonly title: string;
  readonly detail: string | null;
  /** Identifica la ocurrencia; sirve de código de correlación para soporte. */
  readonly instance: string | null;
  /** Solo en `validation.failed`: un único campo con sus códigos `validation.*`. Vacío en el resto. */
  readonly errors: Readonly<Record<string, readonly string[]>>;
  /**
   * Código exacto del fallo (ADR-0172 §2.5, G-1465): coincide con `code` salvo donde `code` es genérico (`common.not_found`,
   * `validation.failed`, `precondition.failed`). Para el registro y soporte, no para la pantalla. Ausente si no viene o está roto.
   */
  readonly errorCode?: string;
  /**
   * Reglas rotas (ADR-0172 §2.5, G-1466): una por regla, con el texto para la persona en `message`. Aditiva: la interfaz sigue
   * leyendo `errors`; ausente si no viene o está rota.
   */
  readonly brokenRules?: readonly ProblemBrokenRule[];
  /**
   * Solo en `service.activation.requirements_unmet` (API-MDM-004 §6.2): qué falta para activar y, con
   * `usage_tax_treatment_missing`, qué usos. Códigos sin texto: la interfaz los traduce y trata como abiertos.
   */
  readonly activation?: ActivationProblem;
  /**
   * Solo en `party_relationship.role_required` y `party_relationship.role_not_current` (0.8.0, G-790): qué extremo
   * falla, quién es y qué roles exigía el tipo. Códigos sin texto: la interfaz pone los nombres de lo que tiene cargado.
   */
  readonly roleRule?: RoleRuleProblem;
  /**
   * Solo en los `422` de consulta (ADR-0283 D4, G-219): `requiredFilters` con `validation.filter_required`, `maxDays` con
   * `validation.range_exceeded` y `maxLimit` con `validation.limit_out_of_range`. Lo que el cliente necesita para corregir.
   */
  readonly query?: QueryProblem;
  /**
   * Solo en `logistics.port_institution.import_invalid` (PROP-MDM-008 §4.3): el informe de la carga, el mismo que con `dryRun`.
   * Ausente o roto, la interfaz cae al texto genérico.
   */
  readonly importReport?: PortInstitutionImportReport;
  /**
   * Solo en `logistics.regime_has_active_types` (RG-06, API-MDM-005 0.14.0, D-1062): los códigos de los tipos de operación
   * activos que usan el régimen, para desactivarlos antes. Vacío si lo detectó la guarda de la transacción.
   */
  readonly activeTypes?: readonly string[];
  /**
   * Solo en `logistics.dangerous_goods_import.import_invalid` (API-MDM-005 0.13.0 §3.9, D-1070): el informe por fila de DI-03, que no
   * aplicó nada. Ausente o roto, la interfaz cae al texto genérico.
   */
  readonly dangerousGoodsImportReport?: DangerousGoodsImportResult;
}

/** Una regla rota del Problem Details: el campo o dato, su código y el texto para la persona. */
export interface ProblemBrokenRule {
  readonly property: string;
  readonly code: string;
  readonly message: string;
}

export interface QueryProblem {
  readonly requiredFilters?: readonly string[];
  readonly maxDays?: number;
  readonly maxLimit?: number;
}

export interface RoleRuleProblem {
  readonly end: 'from' | 'to';
  readonly partyId: string;
  readonly kindCode: string;
  readonly requiredRoleTypeCodes: readonly string[];
}

export interface ActivationProblem {
  readonly unmetRequirements: readonly string[];
  readonly usageKinds: readonly UsageKind[];
}

type TransversalProblem = { [C in TransversalCode]: ProblemBase & { readonly status: SingleStatusCodes[C]; readonly code: C } }[TransversalCode];

/** Unión discriminada por `status` y `code`: el par siempre es uno de los que publica el contrato. */
export type MdmProblem =
  | (ProblemBase & { readonly status: 404; readonly code: 'geo.country.schema_not_declared' })
  /** Dato con licencia de uso interno pedido por un cliente externo (API-MDM-003, G-623). */
  | (ProblemBase & { readonly status: 403; readonly code: 'geo.license.restricted' })
  /** El mismo usuario aprueba o rechaza su propia activación (API-MDM-004 §3.2, D-056 (3)). */
  | (ProblemBase & { readonly status: 403; readonly code: 'service.activation.self_approval' })
  | (ProblemBase & { readonly status: 400; readonly code: BadRequestCode })
  | (ProblemBase & { readonly status: 409; readonly code: ConflictCode })
  | (ProblemBase & { readonly status: 422; readonly code: UnprocessableCode })
  | TransversalProblem;

export type MdmErrorCode = MdmProblem['code'];

function isMember<T extends string>(values: readonly T[], value: string): value is T {
  return (values as readonly string[]).includes(value);
}

function isTransversalCode(code: string): code is TransversalCode {
  return Object.hasOwn(SINGLE_STATUS_CODES, code);
}

function transversal(status: number, code: string, base: ProblemBase): MdmProblem | null {
  if (!isTransversalCode(code) || SINGLE_STATUS_CODES[code] !== status) return null;
  // Aserción justificada: se acaba de comprobar que `status` es el que el contrato asigna a `code`.
  return { ...base, status: SINGLE_STATUS_CODES[code], code } as TransversalProblem;
}

/** Construye el problema tipado si el par estado-código existe en el contrato. */
export function problemOf(status: number, code: string, base: ProblemBase): MdmProblem | null {
  return specificProblem(status, code, base) ?? listedProblem(status, code, base);
}

/** Códigos de negocio con un estado distinto de 400, 409 y 422. */
function specificProblem(status: number, code: string, base: ProblemBase): MdmProblem | null {
  if (status === 404 && code === 'geo.country.schema_not_declared') return { ...base, status, code };
  if (status === 403 && code === 'service.activation.self_approval') return { ...base, status, code };
  if (status === 403 && code === 'geo.license.restricted') return { ...base, status, code };
  return null;
}

function listedProblem(status: number, code: string, base: ProblemBase): MdmProblem | null {
  if (status === 400 && isMember(BAD_REQUEST_CODES, code)) return { ...base, status, code };
  if (status === 409 && isMember(CONFLICT_CODES, code)) return { ...base, status, code };
  if (status === 422 && isMember(UNPROCESSABLE_CODES, code)) return { ...base, status, code };
  return transversal(status, code, base);
}

const optionalText = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const parseErrors = dictionary(array(text()));
const parseRequirements = array(text({ min: 1, max: 100 }));
const parseUsageKinds = array(oneOf(USAGE_KINDS), 2);

/** Extensión de `service.activation.requirements_unmet`; ausente o rota, la interfaz cae al texto genérico. */
function activationOf(code: string, input: Readonly<Record<string, unknown>>): ActivationProblem | null {
  if (code !== 'service.activation.requirements_unmet') return null;
  const requirements = parseRequirements(input.unmetRequirements ?? [], '$.unmetRequirements');
  const kinds = parseUsageKinds(input.usageKinds ?? [], '$.usageKinds');
  if (!requirements.ok || !kinds.ok) return null;
  return { unmetRequirements: requirements.value, usageKinds: kinds.value };
}

const ROLE_RULE_CODES: readonly string[] = ['party_relationship.role_required', 'party_relationship.role_not_current'];
const parseRoleCodes = array(text({ min: 1, max: 50 }), 20);
const parseEnd = oneOf(['from', 'to'] as const);

/** Extensión de los 422 de roles de una relación; ausente o rota, la interfaz cae al texto genérico. */
function roleRuleOf(code: string, input: Readonly<Record<string, unknown>>): RoleRuleProblem | null {
  if (!ROLE_RULE_CODES.includes(code)) return null;
  const end = parseEnd(input.end, '$.end');
  const partyId = uuid(input.partyId, '$.partyId');
  const kindCode = text({ min: 1, max: 50 })(input.kindCode, '$.kindCode');
  const roles = parseRoleCodes(input.requiredRoleTypeCodes, '$.requiredRoleTypeCodes');
  if (!end.ok || !partyId.ok || !kindCode.ok || !roles.ok) return null;
  return { end: end.value, partyId: partyId.value, kindCode: kindCode.value, requiredRoleTypeCodes: roles.value };
}

type Extensions = Pick<ProblemBase, 'activation' | 'roleRule' | 'query' | 'importReport' | 'activeTypes'>;

const parseErrorCode = text({ min: 1, max: 200 });

/** `brokenRules` tolerante: si falta o una entrada no trae sus tres textos, se ignora entera (es aditiva, G-1466). */
function brokenRulesOf(input: unknown): readonly ProblemBrokenRule[] | null {
  if (!Array.isArray(input)) return null;
  const rules: ProblemBrokenRule[] = [];
  for (const item of input as readonly unknown[]) {
    if (!isRecord(item)) return null;
    const { property, code, message } = item;
    if (typeof property !== 'string' || typeof code !== 'string' || typeof message !== 'string') return null;
    rules.push({ property, code, message });
  }
  return rules;
}

/** `errorCode` y `brokenRules` (ADR-0172 §2.5): opcionales y tolerantes, nunca invalidan el Problem Details. */
function errorDetailOf(input: Readonly<Record<string, unknown>>): Pick<ProblemBase, 'errorCode' | 'brokenRules'> {
  const errorCode = parseErrorCode(input.errorCode, '$.errorCode');
  const brokenRules = brokenRulesOf(input.brokenRules);
  return {
    ...(errorCode.ok ? { errorCode: errorCode.value } : {}),
    ...(brokenRules === null ? {} : { brokenRules }),
  };
}

function baseOf(title: string, input: Readonly<Record<string, unknown>>, errors: ProblemBase['errors'], extensions: Extensions): ProblemBase {
  return {
    title,
    detail: optionalText(input.detail),
    instance: optionalText(input.instance),
    errors,
    ...errorDetailOf(input),
    ...extensions,
  };
}

const parseFilters = array(text({ min: 1, max: 50 }), 20);

/** Extensión de los `422` de consulta; ausente o rota, la interfaz cae al texto genérico. */
function queryOf(code: string, input: Readonly<Record<string, unknown>>): QueryProblem | null {
  if (code === 'validation.filter_required') {
    const filters = parseFilters(input.requiredFilters, '$.requiredFilters');
    return filters.ok ? { requiredFilters: filters.value } : null;
  }
  if (code === 'validation.range_exceeded') return Number.isInteger(input.maxDays) ? { maxDays: input.maxDays as number } : null;
  if (code === 'validation.limit_out_of_range') return Number.isInteger(input.maxLimit) ? { maxLimit: input.maxLimit as number } : null;
  return null;
}

/** Informe de la carga masiva en su `422` (PROP-MDM-008 §4.3); ausente o roto, la interfaz cae al texto genérico. */
function importReportOf(code: string, input: Readonly<Record<string, unknown>>): PortInstitutionImportReport | null {
  if (code !== 'logistics.port_institution.import_invalid') return null;
  // El informe viaja en la raíz del Problem Details (sus campos) o anidado en `report`: se aceptan las dos formas.
  const result = parsePortInstitutionImportReport(isRecord(input.report) ? input.report : input, '$.report');
  return result.ok ? result.value : null;
}

const parseActiveTypes = array(text({ min: 1, max: 50 }));

/** Extensión de `logistics.regime_has_active_types`; ausente o rota, la interfaz usa los tipos que tiene cargados. */
function activeTypesOf(code: string, input: Readonly<Record<string, unknown>>): readonly string[] | null {
  if (code !== 'logistics.regime_has_active_types') return null;
  const result = parseActiveTypes(input.activeTypes ?? [], '$.activeTypes');
  return result.ok ? result.value : null;
}

/** Informe de DI-03 en su `422` `import_invalid` (D-1070), anidado en `report`; ausente o roto, `null`. */
function dangerousGoodsImportReportOf(code: string, input: Readonly<Record<string, unknown>>): DangerousGoodsImportResult | null {
  if (code !== 'logistics.dangerous_goods_import.import_invalid' || !isRecord(input.report)) return null;
  const result = parseDangerousGoodsImportResult(input.report, '$.report');
  return result.ok ? result.value : null;
}

function extensionsOf(code: string, input: Readonly<Record<string, unknown>>): Extensions {
  const activation = activationOf(code, input);
  const activeTypes = activeTypesOf(code, input);
  const dangerousGoodsImportReport = dangerousGoodsImportReportOf(code, input);
  const roleRule = roleRuleOf(code, input);
  const query = queryOf(code, input);
  const importReport = importReportOf(code, input);
  return {
    ...(activation === null ? {} : { activation }),
    ...(roleRule === null ? {} : { roleRule }),
    ...(query === null ? {} : { query }),
    ...(importReport === null ? {} : { importReport }),
    ...(activeTypes === null ? {} : { activeTypes }),
    ...(dangerousGoodsImportReport === null ? {} : { dangerousGoodsImportReport }),
  };
}

/**
 * `errors` de campos (`validation.failed`), o `null` si no viene. El informe de la carga masiva puede venir en la raíz del
 * `422` y su `errors` es una lista de filas, no el diccionario de campos: ahí se ignora (lo lee `importReportOf`).
 */
function fieldErrorsOf(code: string, input: unknown): ReturnType<typeof parseErrors> | null {
  if (input === undefined || (code === 'logistics.port_institution.import_invalid' && Array.isArray(input))) return null;
  return parseErrors(input, '$.errors');
}

/** Problem Details recibido (`unknown`) a problema tipado, o `null` si no cumple el contrato. */
export function parseProblemDetails(input: unknown): MdmProblem | null {
  if (!isRecord(input)) return null;
  const status = integer(400, 599)(input.status, '$.status');
  const code = text({ min: 1, max: 200 })(input.code, '$.code');
  const title = text()(input.title, '$.title');
  const errors = fieldErrorsOf(code.ok ? code.value : '', input.errors);
  if (!status.ok || !code.ok || !title.ok || errors?.ok === false) return null;
  const base = baseOf(title.value, input, errors?.ok === true ? errors.value : {}, extensionsOf(code.value, input));
  return problemOf(status.value, code.value, base);
}

/** Respuesta de error del servidor, ya validada. La interfaz decide el mensaje por `problem.code`. */
export class MdmProblemError extends Error {
  readonly problem: MdmProblem;
  /** Lo lee `LoadError` de `ui-suite` para mostrarlo a soporte. */
  readonly correlation: string;

  constructor(problem: MdmProblem, correlation: string, options?: ErrorOptions) {
    super(`${problem.status} ${problem.code} (${correlation})`, options);
    this.name = 'MdmProblemError';
    this.problem = problem;
    this.correlation = correlation;
  }
}

/** Sin respuesta del servidor (red). De una lectura no se guardó nada; de una escritura no se sabe (`mayHaveSaved`). */
export class MdmNetworkError extends Error {
  readonly correlation: string;
  /**
   * Sin respuesta A TIEMPO (el tiempo límite de la petición, o el `504`/`408` del gateway), y no un fallo de red o un `502`/`503`:
   * la caché de servidor no lo reintenta, porque repetirlo doblaría la espera (G-1373).
   */
  readonly timedOut: boolean;
  /**
   * Era una escritura: pudo llegar y guardarse aunque no haya respuesta, así que nadie puede decir que no se guardó nada (D-138). El
   * navegador no distingue la que no llegó a salir de la que perdió su respuesta.
   */
  readonly mayHaveSaved: boolean;

  constructor(correlation: string, options?: ErrorOptions & { readonly timedOut?: boolean; readonly mayHaveSaved?: boolean }) {
    super(`Sin respuesta del servidor (${correlation})`, options);
    this.name = 'MdmNetworkError';
    this.correlation = correlation;
    this.timedOut = options?.timedOut === true;
    this.mayHaveSaved = options?.mayHaveSaved === true;
  }
}

/** La respuesta no cumple el contrato: falla cerrado, nunca se muestra a medias. */
export class MdmContractError extends Error {
  readonly correlation: string;
  /** Ruta del primer campo roto y lo esperado: para el registro, no para la pantalla. */
  readonly violation: string;

  constructor(operation: string, violation: string, correlation: string) {
    super(`Respuesta de ${operation} fuera de contrato: ${violation}`);
    this.name = 'MdmContractError';
    this.violation = violation;
    this.correlation = correlation;
  }
}

/** El problema tipado de un error, si es una respuesta de error del contrato. */
export function problemFrom(error: unknown): MdmProblem | null {
  return error instanceof MdmProblemError ? error.problem : null;
}

/** ¿El error es la respuesta del contrato con este `code`? */
export function hasProblemCode(error: unknown, code: MdmErrorCode): boolean {
  return problemFrom(error)?.code === code;
}
