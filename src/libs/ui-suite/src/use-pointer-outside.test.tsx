import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useRecentSearches } from './recent-searches.ts';
import { usePointerOutside } from './use-pointer-outside.ts';

function Panel({ active, onOutside }: { readonly active: boolean; readonly onOutside: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  usePointerOutside(ref, active, onOutside);
  return (
    <>
      <div ref={ref}>
        <button type="button">Dentro</button>
      </div>
      <button type="button">Fuera</button>
    </>
  );
}

describe('usePointerOutside', () => {
  it('avisa al pulsar fuera mientras está activo; dentro, o inactivo, no', () => {
    const onOutside = vi.fn();
    const { rerender } = render(<Panel active onOutside={onOutside} />);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Dentro' }));
    expect(onOutside).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Fuera' }));
    expect(onOutside).toHaveBeenCalledTimes(1);
    rerender(<Panel active={false} onOutside={onOutside} />);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Fuera' }));
    expect(onOutside).toHaveBeenCalledTimes(1);
  });
});

describe('useRecentSearches con un almacén propio', () => {
  it('lee, guarda y borra en el almacén que recibe, con su tope de largo', () => {
    const saved = new Map<string, string>([['clave', JSON.stringify(['ya estaba', 'x'.repeat(41)])]]);
    const store = { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => void saved.set(key, value), removeItem: (key: string) => void saved.delete(key) };
    const { result } = renderHook(() => useRecentSearches('clave', { limit: 2, maxLength: 40, store }));
    // Lo guardado es entrada no confiable: un texto de más de 40 no se lee.
    expect(result.current.items).toEqual(['ya estaba']);
    act(() => result.current.add('nueva'));
    expect(JSON.parse(saved.get('clave') ?? '[]')).toEqual(['nueva', 'ya estaba']);
    act(() => result.current.clear());
    expect(saved.has('clave')).toBe(false);
  });
});
