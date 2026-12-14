import type { ComponentPropsWithRef } from 'react';
import { PageHelp, type PageHelpContent } from './PageHelp.tsx';

interface PageTitleProps extends ComponentPropsWithRef<'h1'> {
  /** Qué es la pantalla: con ella, el icono ⓘ de `PageHelp` va en el mismo renglón, después del título. */
  readonly help?: PageHelpContent;
}

/**
 * Título de pantalla (`<h1>`) con su ayuda al lado (D-1061, pedido del propietario del 2026-11-26: «Tipos de operación ⓘ»).
 * El `<h1>` recibe tal cual sus props (`ref`, `tabIndex`, clases); el icono queda FUERA del encabezado, de modo que su nombre
 * accesible sigue siendo solo el título, y centrado con él. Sin `help`, pinta solo el `<h1>`.
 */
export function PageTitle({ help, children, ...heading }: PageTitleProps) {
  if (help === undefined) return <h1 {...heading}>{children}</h1>;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-1">
      <h1 {...heading}>{children}</h1>
      <PageHelp help={help} />
    </div>
  );
}
