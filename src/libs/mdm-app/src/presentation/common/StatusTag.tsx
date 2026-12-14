import { Tag, type TagSize, type TagTone as SuiteTagTone } from '@suite/ui';
import { MdmIcon, type MdmIconName } from './MdmIcon.tsx';

/**
 * Tonos de la etiqueta de estado de MDM (UI-SIL-001 §4.8, UI-MDM-001 §2): los de `Tag` de `ui-suite` salvo `info`,
 * que es solo de la bandeja de SIL (D-035). Solo `block`, `attention` y `progress` llevan contenedor de color; lo
 * nominal (`ready`, `quiet`) calla con icono y texto, y lo terminal (`outline`) va delineado.
 */
export type TagTone = Exclude<SuiteTagTone, 'info'>;

/** Tamaños de MDM sobre los de `Tag`: `regular` es el `standard` de la cabecera. */
const SIZE: Readonly<Record<'compact' | 'regular', TagSize>> = { compact: 'compact', regular: 'standard' };

interface Props {
  readonly tone: TagTone;
  readonly icon: MdmIconName;
  readonly text: string;
  /** 24 dp en tablas y tarjetas; 32 dp en cabeceras. */
  readonly size?: 'compact' | 'regular';
  /**
   * Sobre la fila seleccionada de una lista-detalle (`secondary-container`): el borde de `outline` pasa a
   * `on-secondary-container`, porque `outline` mide 2,95:1 en oscuro (UI-MDM-001 §2.6, DV-04, G-582).
   */
  readonly onSelected?: boolean;
}

/**
 * Capa fina sobre `Tag` de `ui-suite` (G-580): el mismo estado se ve igual en SIL y en MDM. Solo aporta los iconos
 * locales de MDM (`MdmIcon`) y la API de texto que usan sus pantallas.
 */
export function StatusTag({ tone, icon, text, size = 'compact', onSelected = false }: Props) {
  return (
    <Tag tone={tone} size={SIZE[size]} onSelected={onSelected} renderIcon={(className) => <MdmIcon name={icon} className={className} />}>
      {text}
    </Tag>
  );
}
