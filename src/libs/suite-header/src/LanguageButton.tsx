import { Icon, IconButton, LOCALES, LOCALE_NAMES, parseLocale, setLocale, useDisclosure, useLocale } from '@suite/ui';
import { useId } from 'react';

const TEXTS = {
  es: { button: (name: string) => `Idioma: ${name}`, legend: 'Idioma' },
  en: { button: (name: string) => `Language: ${name}`, legend: 'Language' },
} as const;

/**
 * «Idioma» de la cabecera (D-037 de satelite_ssm, G-703), igual que el del portal: abre un grupo de botones de opción
 * nativos y el cambio es inmediato. Cada idioma se nombra en su propio idioma. `Escape` cierra y devuelve el foco.
 */
export function LanguageButton() {
  const locale = useLocale();
  const t = TEXTS[locale];
  const { open: isOpen, toggle, pinContainer, pinButton, panelId, onKeyDown } = useDisclosure();
  const name = useId();
  return (
    <div ref={pinContainer} role="presentation" className="relative" onKeyDown={onKeyDown}>
      <IconButton ref={pinButton} aria-label={t.button(LOCALE_NAMES[locale])} aria-expanded={isOpen} aria-controls={isOpen ? panelId : undefined} onClick={toggle}>
        <Icon name="translate" />
      </IconButton>
      {isOpen && (
        <div id={panelId} className="absolute top-full right-0 z-40 mt-1 w-56 max-w-screen rounded-xs bg-surface-container py-1 shadow-level-2">
          <fieldset className="flex flex-col px-2 py-2">
            <legend className="px-2 pb-1 text-label-large text-on-surface-variant">{t.legend}</legend>
            {LOCALES.map((option) => (
              <label
                key={option}
                lang={option}
                className="state-layer flex min-h-12 cursor-pointer items-center gap-3 rounded-sm px-2 text-body-large text-on-surface has-checked:bg-secondary-container has-checked:text-on-secondary-container"
              >
                <input
                  type="radio"
                  name={name}
                  value={option}
                  checked={locale === option}
                  onChange={(event) => {
                    const chosen = parseLocale(event.target.value);
                    if (chosen !== null) setLocale(chosen);
                  }}
                  className="size-5 shrink-0 cursor-pointer accent-primary"
                />
                {LOCALE_NAMES[option]}
              </label>
            ))}
          </fieldset>
        </div>
      )}
    </div>
  );
}
