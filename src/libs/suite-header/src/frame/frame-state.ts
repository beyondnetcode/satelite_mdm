import { useEffect, useRef, useState } from 'react';
import { NavigationType, useNavigationType } from 'react-router';

/* Estado del marco de un sistema (`SystemFrame.tsx`): foco al cambiar de pantalla, riel plegado y menú modal. */

/** Al cambiar de pantalla el foco pasa al contenido: en una SPA se quedaría en el enlace de la pantalla anterior. */
export function useFocusOnScreenChange(key: string) {
  const navigationType = useNavigationType();
  const main = useRef<HTMLElement>(null);
  const first = useRef(navigationType === NavigationType.Pop);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    main.current?.focus({ preventScroll: true });
  }, [key]);
  return main;
}

const RAIL_STORAGE_KEY = 'suite.rail.collapsed';

/** El riel plegado por el usuario se recuerda en el navegador; sin almacenamiento, arranca desplegado. */
export function useRailCollapsed(): readonly [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return globalThis.localStorage.getItem(RAIL_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggle = (): void => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      globalThis.localStorage.setItem(RAIL_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Sin almacenamiento el estado vive solo en esta pantalla.
    }
  };
  return [collapsed, toggle];
}

/**
 * El cajón y el riel modal se cierran al cambiar de clase de ventana: no quedan abiertos sin su botón ni reaparecen
 * abiertos al volver (estado que se reinicia durante el render, sin efecto).
 */
export function useMenuOpen(sizeClass: string): readonly [boolean, (open: boolean) => void] {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuSizeClass, setMenuSizeClass] = useState(sizeClass);
  if (menuSizeClass !== sizeClass) {
    setMenuSizeClass(sizeClass);
    setMenuOpen(false);
  }
  return [menuOpen, setMenuOpen];
}
