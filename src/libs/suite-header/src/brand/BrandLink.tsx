import { useBranding } from '@suite/ui';
import type { MouseEvent } from 'react';
import { Link } from 'react-router';
import { SuiteLogo } from './SuiteLogo.tsx';
import { homeLinkLabel } from './brand-texts.ts';

interface Props {
  /** Escribe el nombre del producto junto al isotipo (la barra de la suite y la de cada sistema desde `expanded`). */
  readonly withText: boolean;
  /** Para pedir confirmación si hay cambios sin guardar antes de salir de SIL. */
  readonly onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
}

/**
 * Marca de la cabecera (anexo A1 §11.6, M-05): el logotipo del tenant (32 dp) antes del nombre del producto, como un
 * enlace al inicio con nombre accesible «{producto}, inicio». Producto y logotipo los configura el tenant en Studio
 * (D-053). El logotipo es decorativo: el nombre lo da el enlace.
 */
export function BrandLink({ withText, onClick }: Props) {
  const { productName } = useBranding();
  return (
    <Link
      to="/"
      aria-label={homeLinkLabel(productName)}
      {...(onClick === undefined ? {} : { onClick })}
      className="state-layer -ml-1 flex min-h-12 min-w-0 shrink items-center gap-3 rounded-full px-1 pe-3 text-on-surface"
    >
      <SuiteLogo shape="isotype" size="bar" surface="surface" />
      {withText && <span className="truncate text-title-medium medium:text-title-large">{productName}</span>}
    </Link>
  );
}
