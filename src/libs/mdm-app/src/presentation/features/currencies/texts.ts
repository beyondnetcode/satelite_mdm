import { localized } from '@suite/ui';

/** Microcopy de «Monedas» (D-068). */
export const CURRENCY_TEXTS = localized({
  es: {
    title: 'Monedas',
    loading: 'las monedas',
    code: 'Código',
    name: 'Nombre',
    numericCode: 'Código numérico',
    minorUnits: 'Decimales',
    status: 'Estado',
    count: (total: number) => (total === 1 ? '1 moneda' : `${String(total)} monedas`),
    caption: (total: number) => `Monedas: ${String(total)}`,
    showInactive: 'Mostrar inactivas',
    showInactiveHelp: 'Incluye las que ya no se ofrecen.',
    none: 'No hay monedas activas.',
    noneAtAll: 'Aún no hay monedas.',
    hint: 'Activa «Mostrar inactivas» para ver también las que ya no se ofrecen.',
  },
  en: {
    title: 'Currencies',
    loading: 'the currencies',
    code: 'Code',
    name: 'Name',
    numericCode: 'Numeric code',
    minorUnits: 'Decimals',
    status: 'Status',
    count: (total: number) => (total === 1 ? '1 currency' : `${String(total)} currencies`),
    caption: (total: number) => `Currencies: ${String(total)}`,
    showInactive: 'Show inactive',
    showInactiveHelp: 'Includes the ones no longer offered.',
    none: 'There are no active currencies.',
    noneAtAll: 'There are no currencies yet.',
    hint: 'Turn on “Show inactive” to see the ones no longer offered as well.',
  },
});
