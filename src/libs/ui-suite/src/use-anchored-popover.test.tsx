import { act, cleanup, render } from '@testing-library/react';
import { useRef, type CSSProperties } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAnchoredPopover, type AnchoredPopoverOptions } from './use-anchored-popover.ts';

/**
 * jsdom no tiene la API Popover: se simula lo justo (`showPopover`, `hidePopover` y `:popover-open`) para comprobar el
 * ciclo de vida que el hook garantiza: sube el panel, lo coloca, lo sigue y lo baja al cerrarse.
 */
const opened = new WeakSet<Element>();
// eslint-disable-next-line @typescript-eslint/unbound-method -- se guarda el método nativo para llamarlo con .call(this) en el doble.
const nativeMatches = Element.prototype.matches;

function Anchored({ options, place }: { readonly options: AnchoredPopoverOptions; readonly place: (anchor: DOMRect) => CSSProperties }) {
  const anchor = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const style = useAnchoredPopover(anchor, panel, place, options);
  return (
    <>
      <button ref={anchor} type="button">
        Ancla
      </button>
      <div ref={panel} popover="manual" data-testid="panel" style={style} />
    </>
  );
}

describe('useAnchoredPopover', () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
      return selector === ':popover-open' ? opened.has(this) : nativeMatches.call(this, selector);
    });
    Object.assign(HTMLElement.prototype, {
      showPopover(this: HTMLElement) {
        opened.add(this);
      },
      hidePopover(this: HTMLElement) {
        opened.delete(this);
      },
    });
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      callback(0);
      return 1;
    });
  });

  afterEach(() => {
    // Desmontar antes de quitar el doble: la limpieza del hook baja el panel con hidePopover.
    cleanup();
    Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
    Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover');
  });

  it('abierto: sube el panel a la capa superior y lo coloca; al desplazar lo recoloca', () => {
    let top = 10;
    const place = vi.fn(() => ({ top }));
    const { getByTestId } = render(<Anchored options={{ open: true }} place={place} />);
    const panel = getByTestId('panel');
    expect(opened.has(panel)).toBe(true);
    expect(panel.style.top).toBe('10px');
    top = 30;
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    expect(panel.style.top).toBe('30px');
  });

  it('al cerrarse baja el panel y deja de escuchar el desplazamiento', () => {
    const place = vi.fn(() => ({ top: 0 }));
    const { getByTestId, rerender } = render(<Anchored options={{ open: true }} place={place} />);
    const panel = getByTestId('panel');
    rerender(<Anchored options={{ open: false }} place={place} />);
    expect(opened.has(panel)).toBe(false);
    place.mockClear();
    window.dispatchEvent(new Event('scroll'));
    expect(place).not.toHaveBeenCalled();
  });

  it('con `onScroll: dismiss` avisa en vez de seguir al control', () => {
    const onDismiss = vi.fn();
    render(<Anchored options={{ open: true, onScroll: 'dismiss', onDismiss }} place={() => ({})} />);
    window.dispatchEvent(new Event('scroll'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('sin la API Popover no coloca nada y deja actuar a quien lo usa', () => {
    Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
    Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover');
    const withoutTopLayer = vi.fn();
    const place = vi.fn(() => ({ top: 1 }));
    const { getByTestId } = render(<Anchored options={{ open: true, withoutTopLayer }} place={place} />);
    expect(withoutTopLayer).toHaveBeenCalledWith(getByTestId('panel'));
    expect(place).not.toHaveBeenCalled();
  });
});
