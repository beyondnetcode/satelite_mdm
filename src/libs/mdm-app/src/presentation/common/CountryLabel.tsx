import { countryFlag } from './country-flag.ts';

/** Bandera (decorativa, oculta a las tecnologías de apoyo) y texto del país. */
export function CountryLabel({ code, text }: { readonly code: string; readonly text: string }) {
  const flag = countryFlag(code);
  return (
    <span className="inline-flex items-center gap-2">
      {flag !== '' && <span aria-hidden="true">{flag}</span>}
      <span>{text}</span>
    </span>
  );
}
