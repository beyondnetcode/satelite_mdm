import { Icon } from '@suite/ui';

/**
 * Aviso fijo mientras esta pestaña muestra el BORRADOR de la marca en toda la aplicación (white labeling, D-054): los demás
 * usuarios siguen viendo lo publicado. Es una región con nombre, para que el lector de pantalla la encuentre.
 */
export function DraftPreviewBar({ onExit }: { readonly onExit: () => void }) {
  return (
    <aside
      aria-label="Vista previa de la marca"
      className="fixed top-20 left-1/2 z-50 flex max-w-full -translate-x-1/2 items-center gap-3 rounded-full bg-inverse-surface py-2 ps-4 pe-2 text-inverse-on-surface shadow-level-3"
    >
      <Icon name="visibility" />
      <span className="text-label-large">Vista previa del borrador de la marca: solo la ves tú.</span>
      {/* Botón de texto sobre `inverse-surface`: su color es `inverse-primary` (M3, barra de aviso). */}
      <button
        type="button"
        onClick={onExit}
        className="state-layer target-48 inline-flex min-h-10 cursor-pointer items-center rounded-button px-3 text-label-large text-inverse-primary"
      >
        Salir de la vista previa
      </button>
    </aside>
  );
}
