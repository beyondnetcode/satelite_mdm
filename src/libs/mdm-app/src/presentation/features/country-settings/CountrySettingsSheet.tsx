import type { CountrySettings, Currency } from '@mdm/contracts';
import { ErrorSummary, MultiMasterDataField, SelectField, TextField, intlLocale, useSnackbar } from '@suite/ui';
import { useId, useState } from 'react';
import { useCountrySettingsCache } from '../../../application/country-settings-queries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { countriesExcept, countryName } from '../../../domain/country-names.ts';
import {
  CHECKED_SETTINGS_FIELDS,
  draftOfSettings,
  settingsIssues,
  timeZoneOptions,
  toCountrySettingsInput,
  type CountrySettingsDraft,
  type CountrySettingsField,
} from '../../../domain/country-settings-form.ts';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../common/problem-text.ts';
import { COUNTRY_SETTINGS_TEXTS as T } from './texts.ts';

const currencyLabel = (code: string, currencies: readonly Currency[]): string => {
  const name = currencies.find((item) => item.code === code)?.name;
  return name === undefined ? code : `${name} (${code})`;
};

type Errors = Partial<Record<CountrySettingsField | 'country', string>>;

function errorsOf(country: string, draft: CountrySettingsDraft): Errors {
  const issues = settingsIssues(draft);
  return {
    ...(country === '' ? { country: T.issues.country } : {}),
    ...(issues.currency === undefined ? {} : { currency: T.issues.currency }),
    ...(issues.timeZone === undefined ? {} : { timeZone: T.issues.timeZone }),
    ...(issues.formatLocale === undefined ? {} : { formatLocale: issues.formatLocale === 'locale' ? T.issues.locale : T.issues.formatLocale }),
  };
}

interface Props {
  /** La que se cambia; `null` para agregar un país. */
  readonly current: CountrySettings | null;
  /** Los países que ya la tienen: no se vuelven a ofrecer. */
  readonly declared: readonly string[];
  readonly currencies: readonly Currency[];
  readonly onClose: () => void;
}

/** Alta y cambio de la configuración regional de un país (RS-03 de API-MDM-006), con `regional.approve`. */
export function CountrySettingsSheet({ current, declared, currencies, onClose }: Props) {
  const gateway = useMdmGateway();
  const cache = useCountrySettingsCache();
  const snackbar = useSnackbar();
  const formId = useId();
  const [version, setVersion] = useState(current?.version ?? null);
  const [reloading, setReloading] = useState(false);
  const [initial] = useState(() => draftOfSettings(current));
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [countryCode, setCountryCode] = useState(current?.countryCode ?? '');
  const [countries] = useState(() => countriesExcept(declared, intlLocale()));
  const name = countryCode === '' ? '' : countryName(countryCode, intlLocale());
  const id = (field: CountrySettingsField | 'country'): string => `${formId}-${field}`;

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    const found = errorsOf(countryCode, draft);
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const outcome = await attemptWrite(() => gateway.saveCountrySettings(countryCode, toCountrySettingsInput(draft), version));
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    if (outcome.kind !== 'saved') {
      logProblem('RS-03', outcome.error);
      return { kind: 'failed', error: outcome.error };
    }
    await cache.afterWrite();
    snackbar.show({ text: T.saved(name) });
    onClose();
    return { kind: 'idle' };
  });

  async function reload(keepDraft: boolean): Promise<void> {
    setReloading(true);
    const fresh = await cache.reload(countryCode);
    setReloading(false);
    if (fresh === undefined) return;
    setVersion(fresh?.version ?? null);
    if (!keepDraft) setDraft(draftOfSettings(fresh));
    submit.dismiss();
  }

  function change(patch: Partial<CountrySettingsDraft>): void {
    setDraft((previous) => ({ ...previous, ...patch }));
    setErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([field]) => !Object.hasOwn(patch, field))));
  }

  // Se ofrecen las activas y las que el país ya tenía, aunque después se desactivaran.
  const offered = currencies.filter((item) => item.isActive || item.code === draft.currency || draft.otherCurrencies.includes(item.code)).map((item) => ({ id: item.code, name: currencyLabel(item.code, currencies) }));
  const zones = timeZoneOptions([draft.timeZone, ...draft.otherTimeZones]).map((zone) => ({ id: zone, name: zone }));
  const summary = (['country', ...CHECKED_SETTINGS_FIELDS] as const).flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: id(field), message }];
  });
  const entries = <K extends string>(names: Readonly<Record<K, string>>) => Object.entries<string>(names).map(([key, name]) => ({ id: key, name }));

  return (
    <FormSheet
      title={current === null ? T.addTitle : T.changeTitle(name)}
      formId={formId}
      submitLabel={T.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={JSON.stringify(draft) !== JSON.stringify(initial) || (current === null && countryCode !== '')}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} onReload={() => void reload(true)} onDiscard={() => void reload(false)} reloading={reloading} conflictText={T.conflict} context={{ notFoundSubject: 'el país' }} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      {current === null && (
        <SelectField
          fieldId={id('country')}
          data-autofocus=""
          label={T.country}
          required
          emptyText={T.choose}
          value={countryCode}
          options={countries}
          error={errors.country}
          onChange={(event) => {
            setCountryCode(event.target.value);
            setErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([field]) => field !== 'country')));
          }}
        />
      )}
      <SelectField fieldId={id('currency')} {...(current === null ? {} : { 'data-autofocus': '' })} label={T.currency} required help={T.currencyHelp} emptyText={T.choose} value={draft.currency} options={offered} error={errors.currency} onChange={(event) => change({ currency: event.target.value })} />
      <MultiMasterDataField
        fieldId={id('otherCurrencies')}
        label={T.otherCurrencies}
        emptyText={T.noOthers}
        options={offered.filter((option) => option.id !== draft.currency)}
        selection={draft.otherCurrencies.filter((code) => code !== draft.currency)}
        onValueChange={(otherCurrencies) => change({ otherCurrencies })}
      />
      <SelectField fieldId={id('timeZone')} label={T.timeZone} required help={T.timeZoneHelp} emptyText={T.choose} value={draft.timeZone} options={zones} error={errors.timeZone} onChange={(event) => change({ timeZone: event.target.value })} />
      <MultiMasterDataField
        fieldId={id('otherTimeZones')}
        label={T.otherTimeZones}
        emptyText={T.noOthers}
        options={zones.filter((option) => option.id !== draft.timeZone)}
        selection={draft.otherTimeZones.filter((zone) => zone !== draft.timeZone)}
        onValueChange={(otherTimeZones) => change({ otherTimeZones })}
      />
      <TextField fieldId={id('formatLocale')} label={T.formatLocale} required spellCheck={false} maxLength={35} help={T.formatLocaleHelp} value={draft.formatLocale} error={errors.formatLocale} onChange={(event) => change({ formatLocale: event.target.value })} />
      <SelectField fieldId={id('measurementSystem')} label={T.measurementSystem} value={draft.measurementSystem} options={entries(T.systems)} onChange={(event) => change({ measurementSystem: event.target.value || draft.measurementSystem })} />
      <SelectField fieldId={id('weekStart')} label={T.weekStart} value={draft.weekStart} options={entries(T.weekStarts)} onChange={(event) => change({ weekStart: event.target.value || draft.weekStart })} />
      <SelectField fieldId={id('clockCycle')} label={T.clockCycle} value={draft.clockCycle} options={entries(T.clockCycles)} onChange={(event) => change({ clockCycle: event.target.value || draft.clockCycle })} />
    </FormSheet>
  );
}
