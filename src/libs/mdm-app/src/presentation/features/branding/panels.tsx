import {
  CONTRAST_PAIRS,
  TYPEFACE_STACKS,
  WCAG_AA_TEXT,
  compileTheme,
  contrastRatio,
  isHexColor,
  platformColors,
  scopedVariables,
  type ButtonShape,
  type ContrastLevel,
  type CornerScale,
  type CssVariables,
  type PaletteStyle,
  type TypefaceId,
} from '@sil/ui-tokens';
import {
  ASSET_RULES,
  ASSET_SLOTS,
  FONT_DATA_URL_MAX,
  NAME_LIMIT,
  SEED_NAMES,
  TEXT_LIMIT,
  assetMessage,
  brandKitTheme,
  kilobytesOf,
  type AssetSlot,
  type BrandIdentity,
  type BrandKit,
  type SeedName,
} from '@suite/studio';
import { RadioGroup, TextField } from '@suite/ui';
import { useId, useMemo } from 'react';
import { AssetField, FilePicker, SeedField, readAsDataUrl } from './fields.tsx';
import { BRANDING_TEXTS as T } from './texts.ts';
import type { BrandDraft } from './use-brand-draft.ts';

interface PanelProps {
  readonly draft: BrandDraft;
}

const options = <K extends string>(labels: Readonly<Record<K, string>>) =>
  (Object.entries(labels) as Array<[K, string]>).map(([value, label]) => ({ value, label }));

// ——— Identidad ———————————————————————————————————————————————————————————————————————————————————————————————————

export function IdentityPanel({ draft }: PanelProps) {
  const { kit, update, error } = draft;
  const set = (field: keyof BrandIdentity, required: boolean) => (value: string) =>
    update({ ...kit, identity: { ...kit.identity, [field]: required || value.trim() !== '' ? value : null } });
  const field = (name: keyof BrandIdentity, [label, help]: readonly [string, string], { required = false, limit = NAME_LIMIT } = {}) => (
    <TextField
      label={label}
      help={help}
      required={required}
      maxLength={limit}
      value={kit.identity[name] ?? ''}
      onChange={(event) => set(name, required)(event.target.value)}
      error={error(`identity.${name}`)}
    />
  );
  return (
    <div className="grid gap-4 medium:grid-cols-2">
      {field('companyName', [T.identity.companyName, T.identity.companyHelp], { required: true })}
      {field('productName', [T.identity.productName, T.identity.productHelp], { required: true })}
      {field('instanceName', [T.identity.instanceName, T.identity.instanceHelp])}
      {field('tagline', [T.identity.tagline, T.identity.taglineHelp], { limit: TEXT_LIMIT })}
      <div className="medium:col-span-2">{field('footerText', [T.identity.footerText, T.identity.footerHelp], { limit: TEXT_LIMIT })}</div>
    </div>
  );
}

// ——— Recursos gráficos ——————————————————————————————————————————————————————————————————————————————————————————

const ACCEPT: Readonly<Record<string, string>> = { 'svg+xml': 'image/svg+xml', 'x-icon': 'image/x-icon', 'vnd.microsoft.icon': 'image/vnd.microsoft.icon' };
const acceptOf = (slot: AssetSlot) => ASSET_RULES[slot].types.map((type) => ACCEPT[type] ?? `image/${type}`).join(',');

export function AssetsPanel({ draft }: PanelProps) {
  const { kit, update, error, setFileError } = draft;
  const setAsset = (slot: AssetSlot, value: string | null) => update({ ...kit, assets: { ...kit.assets, [slot]: value } });
  const pick = (slot: AssetSlot) => (file: File) =>
    readAsDataUrl(file, ASSET_RULES[slot].max, (result) => {
      if ('error' in result) {
        setFileError(`assets.${slot}`, result.error === 'large' ? assetMessage(slot) : T.assets.unreadable);
        return;
      }
      setFileError(`assets.${slot}`, null);
      setAsset(slot, result.value);
    });
  return (
    <div className="flex flex-col gap-4">
      <p className="text-body-medium text-on-surface-variant">{T.assets.intro}</p>
      <div className="grid gap-4 large:grid-cols-2">
        {ASSET_SLOTS.map((slot) => (
          <AssetField
            key={slot}
            label={T.assets.slots[slot].label}
            help={`${T.assets.slots[slot].help} ${assetMessage(slot).replace('Usa una imagen', T.assets.formatPrefix).replace(', o una dirección https', '')}`}
            value={kit.assets[slot]}
            accept={acceptOf(slot)}
            error={error(`assets.${slot}`)}
            onPick={pick(slot)}
            onRemove={() => {
              setFileError(`assets.${slot}`, null);
              setAsset(slot, null);
            }}
          />
        ))}
      </div>
    </div>
  );
}

// ——— Paleta ——————————————————————————————————————————————————————————————————————————————————————————————————————

const PLATFORM = platformColors();
const SEED_ROLE: Readonly<Record<SeedName, string>> = {
  primary: 'primary',
  secondary: 'secondary',
  tertiary: 'tertiary',
  neutral: 'surface-container-highest',
  neutralVariant: 'outline',
  error: 'error',
  success: 'success',
  warning: 'warning',
  brand: 'brand',
};
const SWATCHES = ['primary', 'primary-container', 'secondary', 'secondary-container', 'tertiary', 'surface', 'surface-container', 'on-surface', 'outline', 'error', 'success', 'warning', 'brand'] as const;

/** Las variables del borrador en un esquema (lo que pinta la vista previa). */
export function useDraftVariables(kit: BrandKit, scheme: 'light' | 'dark'): CssVariables {
  return useMemo(() => scopedVariables(compileTheme(brandKitTheme(kit)), scheme, PLATFORM), [kit, scheme]);
}

/** El valor de un rol en las variables del borrador (que ya llevan los de la plataforma en lo que no redefine). */
const roleValue = (vars: CssVariables, role: string): string => vars[`--md-sys-color-${role}`] ?? '';

/** Un `#rrggbb` válido para el selector nativo; si no lo hubiera, el primario de la plataforma. */
const safeHex = (value: string): string => (isHexColor(value) ? value : (PLATFORM.light['--md-sys-color-primary'] ?? ''));

export function PalettePanel({ draft }: PanelProps) {
  const { kit, update, error } = draft;
  const light = useDraftVariables(kit, 'light');
  const dark = useDraftVariables(kit, 'dark');
  const setPalette = (patch: Partial<BrandKit['palette']>) => update({ ...kit, palette: { ...kit.palette, ...patch } });
  return (
    <div className="flex flex-col gap-6">
      <p className="text-body-medium text-on-surface-variant">{T.palette.intro}</p>
      <div className="grid gap-4 medium:grid-cols-2">
        <RadioGroup<PaletteStyle> legend={T.palette.style} help={T.palette.styleHelp} options={options(T.palette.styles)} value={kit.palette.style} onChange={(style) => setPalette({ style })} />
        <RadioGroup<ContrastLevel> legend={T.palette.contrast} options={options(T.palette.contrasts)} value={kit.palette.contrast} onChange={(contrast) => setPalette({ contrast })} />
      </div>
      <div className="grid gap-4 large:grid-cols-2">
        {SEED_NAMES.map((seed) => (
          <SeedField
            key={seed}
            label={T.palette.seeds[seed].label}
            help={T.palette.seeds[seed].help}
            value={kit.palette[seed]}
            fallback={safeHex(roleValue(light, SEED_ROLE[seed]))}
            error={error(`palette.${seed}`)}
            onChange={(value) => setPalette({ [seed]: value })}
          />
        ))}
      </div>
      <RoleSwatches light={light} dark={dark} />
      <ContrastChecks light={light} dark={dark} />
    </div>
  );
}

function RoleSwatches({ light, dark }: { readonly light: CssVariables; readonly dark: CssVariables }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-title-medium">
        {T.palette.roles}
      </h3>
      {(
        [
          ['light', light],
          ['dark', dark],
        ] as const
      ).map(([scheme, vars]) => (
        <div key={scheme} className="flex flex-col gap-1">
          <span className="text-label-medium text-on-surface-variant">{scheme === 'light' ? T.preview.light : T.preview.dark}</span>
          <ul className="flex flex-wrap gap-2">
            {SWATCHES.map((role) => (
              <li key={role} className="flex w-24 flex-col gap-1">
                <span aria-hidden="true" className="h-10 rounded-sm border border-outline-variant" style={{ backgroundColor: roleValue(vars, role) }} />
                <span className="truncate text-label-small">{role}</span>
                <span className="text-label-small text-on-surface-variant">{roleValue(vars, role)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function ContrastChecks({ light, dark }: { readonly light: CssVariables; readonly dark: CssVariables }) {
  const id = useId();
  const rows = (['light', 'dark'] as const).flatMap((scheme) =>
    CONTRAST_PAIRS.map(([background, foreground]) => {
      const vars = scheme === 'light' ? light : dark;
      const ratio = contrastRatio(roleValue(vars, background), roleValue(vars, foreground));
      return { key: `${scheme}-${background}`, scheme, pair: `${foreground} / ${background}`, ratio, ok: ratio >= WCAG_AA_TEXT };
    }),
  );
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-title-medium">
        {T.palette.checks}
      </h3>
      <ul className="grid gap-1 medium:grid-cols-2">
        {rows.map((row) => (
          <li key={row.key} className={row.ok ? 'text-body-small' : 'text-body-small text-error'}>
            {`${row.scheme === 'light' ? T.preview.light : T.preview.dark} · `}
            {T.palette.ratio(row.pair, row.ratio.toFixed(2).replace('.', ','), row.ok)}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ——— Tipografía —————————————————————————————————————————————————————————————————————————————————————————————————

export function TypographyPanel({ draft }: PanelProps) {
  const { kit, update, error, setFileError } = draft;
  const { typeface, customFont } = kit.typography;
  const helpId = useId();
  const setTypography = (patch: Partial<BrandKit['typography']>) => update({ ...kit, typography: { ...kit.typography, ...patch } });
  const pickFont = (file: File) =>
    readAsDataUrl(file, FONT_DATA_URL_MAX, (result) => {
      if ('error' in result) {
        setFileError('typography.customFont', result.error === 'large' ? T.typography.customHelp(kilobytesOf(FONT_DATA_URL_MAX)) : T.assets.unreadable);
        return;
      }
      setFileError('typography.customFont', null);
      // El tipo lo pone la extensión: hay navegadores que no reconocen WOFF2 y lo leen como `application/octet-stream`.
      const type = /\.woff$/iu.test(file.name) ? 'font/woff' : 'font/woff2';
      const dataUrl = result.value.replace(/^data:[^;,]*;base64,/u, `data:${type};base64,`);
      const family = customFont?.family ?? file.name.replace(/\.[^.]+$/u, '').replace(/[^\p{L}\p{N} _-]/gu, ' ').trim().slice(0, 40);
      setTypography({ customFont: { family: family === '' ? T.typography.customFamilyDefault : family, dataUrl } });
    });
  const sampleFamily = typeface === 'custom' ? `'${customFont?.family ?? ''}', ${TYPEFACE_STACKS['system-sans']}` : TYPEFACE_STACKS[typeface];
  const fileError = error('typography.customFont');
  return (
    <div className="flex flex-col gap-4">
      <RadioGroup<TypefaceId> legend={T.typography.family} help={T.typography.familyHelp} options={options(T.typography.families)} value={typeface} onChange={(next) => setTypography({ typeface: next })} />
      {typeface === 'custom' && (
        <div className="grid gap-4 medium:grid-cols-2">
          <TextField
            label={T.typography.customFamily}
            help={T.typography.customFamilyHelp}
            value={customFont?.family ?? ''}
            disabled={customFont === null}
            onChange={(event) => customFont !== null && setTypography({ customFont: { ...customFont, family: event.target.value } })}
            error={error('typography.family')}
          />
          <div className="flex flex-col gap-2">
            <span className="text-body-small text-on-surface-variant">{T.typography.customFile}</span>
            <div>
              <FilePicker label={customFont === null ? T.typography.chooseFont : T.typography.replaceFont} accept=".woff2,.woff,font/woff2,font/woff" describedBy={helpId} onFile={pickFont} />
            </div>
            <p id={helpId} className={fileError === undefined ? 'text-body-small text-on-surface-variant' : 'text-body-small text-error'}>
              {fileError ?? T.typography.customHelp(kilobytesOf(FONT_DATA_URL_MAX))}
            </p>
          </div>
        </div>
      )}
      <p className="rounded-md bg-surface-container p-4 text-title-large" style={{ fontFamily: sampleFamily }}>
        {/* La familia propia la declara la vista previa (`BrandPreview`), siempre montada junto a esta pestaña. */}
        {T.typography.sample}
      </p>
      <p className="text-body-medium text-on-surface-variant">{T.typography.weights}</p>
    </div>
  );
}

// ——— Elementos ————————————————————————————————————————————————————————————————————————————————————————————————

export function ElementsPanel({ draft }: PanelProps) {
  const { kit, update } = draft;
  const setElements = (patch: Partial<BrandKit['elements']>) => update({ ...kit, elements: { ...kit.elements, ...patch } });
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 medium:grid-cols-2">
        <RadioGroup<CornerScale> legend={T.elements.corners} help={T.elements.cornersHelp} options={options(T.elements.cornerOptions)} value={kit.elements.corners} onChange={(corners) => setElements({ corners })} />
        <RadioGroup<ButtonShape> legend={T.elements.buttons} options={options(T.elements.buttonOptions)} value={kit.elements.buttonShape} onChange={(buttonShape) => setElements({ buttonShape })} />
      </div>
      <p className="text-body-medium text-on-surface-variant">{T.elements.iconography}</p>
    </div>
  );
}

export const PANELS = { identity: IdentityPanel, assets: AssetsPanel, palette: PalettePanel, typography: TypographyPanel, elements: ElementsPanel } as const;
export type PanelId = keyof typeof PANELS;
