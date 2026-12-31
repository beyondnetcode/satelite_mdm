import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderMdm } from '../testing/mdm-harness.tsx';

/* 03:30 UTC del 15 de junio: en Lima es el 14 y en Madrid, el 15. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-06-15T03:30:00Z') });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('«hoy» del tenant (G-731)', () => {
  it.each([
    ['sin región elegida', undefined, '14/06/2026'],
    ['en Madrid', { countryCode: 'ES', timeZone: 'Europe/Madrid' }, '15/06/2026'],
  ])('%s, un alta propone el día de su zona', async (_, tenantRegion, day) => {
    renderMdm({ path: '/mdm/socios-de-negocio/nuevo', ...(tenantRegion === undefined ? {} : { tenantRegion }) });
    const [validFrom] = await screen.findAllByRole('textbox', { name: /Vigente desde/ });
    expect(validFrom).toHaveValue(day);
  });
});
