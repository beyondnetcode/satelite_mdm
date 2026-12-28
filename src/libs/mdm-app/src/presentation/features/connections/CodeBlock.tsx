import type { ReactNode } from 'react';

interface CodeBlockProps {
  readonly title: string;
  readonly text: string;
  /** Acción del bloque (p. ej. «Copiar código»), a la derecha del título. */
  readonly action?: ReactNode;
  /** Sin tope de alto: el ejemplo se lee entero sin una barra dentro de otra. */
  readonly full?: boolean;
}

/** Un texto técnico (petición, respuesta o código), que envuelve en vez de desbordar en pantallas angostas. */
export function CodeBlock({ title, text, action, full = false }: CodeBlockProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-title-small">{title}</h3>
        {action}
      </div>
      <pre translate="no" className={`rounded-sm bg-surface-container-highest p-3 text-body-small wrap-anywhere whitespace-pre-wrap ${full ? '' : 'max-h-96 overflow-y-auto'}`}>
        {text}
      </pre>
    </div>
  );
}
