import { describe, expect, it } from 'vitest';
import { ACTOR_TEXTS, actorLabel, isUserId } from './actor-label.ts';

const ME = '0be70000-0000-4000-8000-000000000005';
const OTHER = '0be70000-0000-4000-8000-000000000007';
const VIEWER = { userId: ME, displayName: 'Ana Arroyo' } as const;
const ANY_GUID = /[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/i;

describe('actorLabel: la web nunca muestra un GUID como nombre (G-565)', () => {
  it('quien mira se ve con su nombre de la sesión', () => {
    expect(actorLabel(ME, VIEWER)).toBe('Ana Arroyo');
    expect(actorLabel(ME.toUpperCase(), VIEWER)).toBe('Ana Arroyo');
    expect(actorLabel(` ${ME} `, VIEWER)).toBe('Ana Arroyo');
  });

  it('si la sesión no trae nombre, quien mira es «tú»', () => {
    expect(actorLabel(ME, { userId: ME, displayName: ' ' })).toBe(ACTOR_TEXTS.you);
    expect(actorLabel(ME, { userId: ME, displayName: ME })).toBe(ACTOR_TEXTS.you);
  });

  it('otra persona, identificada por su GUID, es «otro usuario»', () => {
    expect(actorLabel(OTHER, VIEWER)).toBe(ACTOR_TEXTS.otherUser);
    expect(actorLabel(`{${OTHER}}`, VIEWER)).toBe(ACTOR_TEXTS.otherUser);
    expect(actorLabel(OTHER.replaceAll('-', ''), VIEWER)).toBe(ACTOR_TEXTS.otherUser);
    expect(actorLabel(OTHER, null)).toBe(ACTOR_TEXTS.otherUser);
    expect(actorLabel(ME, null)).toBe(ACTOR_TEXTS.otherUser);
  });

  it('un código legible de registros antiguos o de carga se muestra tal cual', () => {
    expect(actorLabel('analista.mdm', VIEWER)).toBe('analista.mdm');
    expect(actorLabel('mdm-seed', VIEWER)).toBe('mdm-seed');
  });

  it('sin actor, «—»', () => {
    expect(actorLabel(null, VIEWER)).toBe(ACTOR_TEXTS.unknown);
    expect(actorLabel(undefined, VIEWER)).toBe(ACTOR_TEXTS.unknown);
    expect(actorLabel('  ', VIEWER)).toBe(ACTOR_TEXTS.unknown);
  });

  it('ningún resultado contiene un GUID', () => {
    for (const actor of [ME, OTHER, `{${ME}}`, OTHER.toUpperCase(), 'analista.mdm', null]) {
      for (const viewer of [VIEWER, { userId: ME, displayName: ME }, null]) expect(actorLabel(actor, viewer)).not.toMatch(ANY_GUID);
    }
  });

  it('isUserId reconoce GUID y no códigos', () => {
    expect(isUserId(ME)).toBe(true);
    expect(isUserId('analista.mdm')).toBe(false);
  });
});
