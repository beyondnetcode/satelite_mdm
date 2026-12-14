/**
 * Si una acción está disponible o bloqueada, y por qué (regla del propietario del 2026-11-26: la aplicación dice ANTES de actuar
 * qué está mal, por qué y cuál es la salida). Es la forma común de los sistemas de la suite: MDM la usa con sus motivos
 * (`CommandState` de `mdm-app`) y SIL con los suyos (`BlockReason` de `sil-app`). Solo un tipo: no viaja en ejecución. Anticipar no
 * es controlar: el servidor vuelve a autorizar y a validar cada acción (ADR-0165 P-SEC-01).
 */
export type ActionAvailability<Reason> = { readonly kind: 'available' } | { readonly kind: 'blocked'; readonly reason: Reason };
