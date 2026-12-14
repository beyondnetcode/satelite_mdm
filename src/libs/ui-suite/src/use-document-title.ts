import { useEffect } from 'react';
import { useBranding } from './brand/branding.tsx';

/**
 * Sincroniza el título de la pestaña con la pantalla (WCAG 2.4.2; anexo A1 §11.6, M-09): «{pantalla} · {sufijo}».
 * Cada sistema pone su sufijo («SIL · Suite»; la suite, «Suite»). Con `title` nulo, solo el
 * sufijo (S-02). El título es un sistema externo. La palabra «Suite» al final del sufijo es el nombre del producto: se
 * sustituye por el que configuró el tenant en Studio (D-053).
 */
export function useDocumentTitle(title: string | null, suffix: string): void {
  const { productName } = useBranding();
  const branded = suffix.replace(/(^|· )Suite$/u, `$1${productName}`);
  useEffect(() => {
    const previous = document.title;
    document.title = title === null ? branded : `${title} · ${branded}`;
    return () => {
      document.title = previous;
    };
  }, [title, branded]);
}
