import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MdmIcon, type MdmIconName } from './MdmIcon.tsx';

/** Estados de la geografía (UI-MDM-002 §2 y §3.1): cada uno con su glifo local, no con el de otro icono. */
const GEO_STATE_ICONS: readonly MdmIconName[] = ['pending', 'add_circle', 'remove_circle', 'call_split'];

function pathOf(name: MdmIconName) {
  const { container } = render(<MdmIcon name={name} />);
  const svg = container.querySelector('svg');
  return { svg, d: svg?.querySelector('path')?.getAttribute('d') ?? '' };
}

describe('MdmIcon — iconos de estado de la geografía (G-638)', () => {
  it.each(GEO_STATE_ICONS)('dibuja «%s» como SVG decorativo con su trazo', (name) => {
    const { svg, d } = pathOf(name);
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(d).toMatch(/^M/);
  });

  it('cada icono de estado tiene un trazo distinto', () => {
    const paths = GEO_STATE_ICONS.map((name) => pathOf(name).d);
    expect(new Set(paths).size).toBe(GEO_STATE_ICONS.length);
  });
});
