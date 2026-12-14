/**
 * Texto con el que la web nombra a quien hizo algo (`createdBy`, `updatedBy`, `requestedBy`, `activatedBy`...).
 *
 * El contrato de MDM guarda y devuelve el `sub` del portador (un GUID de UMS), no un nombre: MDM no copia nombres de
 * usuario (decisión O12 del propietario, G-565) y el token entre sistemas solo lleva identificadores (ADR-0293 D7).
 * El nombre lo pone quien lo muestra, con lo que ya tiene: la sesión sabe el nombre de quien la abrió. El de otras
 * personas llegará con el directorio de usuarios de UMS (G-565); mientras tanto se dice «otro usuario». Nunca se
 * muestra un GUID.
 */

/** Lo que la web sabe de quien mira la ficha: su `sub` y su nombre, de la sesión de la suite. */
export interface ActorViewer {
  readonly userId: string;
  readonly displayName: string;
}

export const ACTOR_TEXTS = {
  /** Otra persona: su nombre llega con el directorio de UMS (G-565). */
  otherUser: 'otro usuario',
  /** Quien mira, si la sesión no trae su nombre. */
  you: 'tú',
  /** No consta quién. */
  unknown: '—',
} as const;

const GUID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;
/** Un GUID entre llaves o con espacios alrededor tampoco se enseña. */
const BRACED = /^\{(.*)\}$/;

export function isUserId(actor: string): boolean {
  const trimmed = actor.trim();
  return GUID.test(trimmed.replace(BRACED, '$1'));
}

function sameId(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

/**
 * Nombre legible del actor: el de la sesión si es quien mira; «otro usuario» si es un id de usuario; el código tal cual
 * si el registro guarda un código legible (`analista.mdm`, `mdm-seed`); «—» si no consta.
 */
export function actorLabel(actor: string | null | undefined, viewer: ActorViewer | null): string {
  if (actor === null || actor === undefined || actor.trim() === '') return ACTOR_TEXTS.unknown;
  if (viewer !== null && viewer.userId.trim() !== '' && sameId(actor, viewer.userId)) {
    const name = viewer.displayName.trim();
    return name === '' || isUserId(name) ? ACTOR_TEXTS.you : name;
  }
  return isUserId(actor) ? ACTOR_TEXTS.otherUser : actor.trim();
}

/** ¿La etiqueta nombra a alguien? Si no consta quién («—»), la pantalla muestra solo la fecha (D-1072). */
export function isKnownActor(label: string): boolean {
  return label !== ACTOR_TEXTS.unknown;
}
