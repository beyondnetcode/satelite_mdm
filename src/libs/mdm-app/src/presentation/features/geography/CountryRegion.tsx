import type { Country, Currency } from '@mdm/contracts';
import { Button, ErrorSummary, LoadError, MultiMasterDataField, SelectField, TextField, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { currencyQueries } from '../../../application/currency-queries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useCountryCache } from '../../../application/geo-catalog-writes.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import {
  CHECKED_REGION_FIELDS,
  draftOfRegion,
  regionIssues,
  regionSample,
  timeZoneOptions,
  toCountryRegionInput,
  type CountryRegionDraft,
  type CountryRegionField,
} from '../../../domain/country-region-form.ts';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../common/problem-text.ts';
import { REGION_TEXTS as T } from './region-texts.ts';

const currencyLabel = (code: string, currencies: readonly Currency[]): string => {
  const name = currencies.find((item) => item.code === code)?.name;
  return name === undefined ? code : `${name} (${code})`;
};

function Fact({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-label-medium text-on-surface-variant">{label}</dt>
      <dd className="text-body-large break-words">{value}</dd>
    </div>
  );
}

function RegionDetails({ country, currencies }: { readonly country: Country; readonly currencies: readonly Currency[] }) {
  const [now] = useState(() => new Date());
  const { region } = country;
  if (region === null) return <p className="text-body-medium text-on-surface-variant">{T.none}</p>;
  const [currency = '', ...otherCurrencies] = region.currencyCodes;
  const sample = regionSample(region, currencies.find((item) => item.code === currency)?.minorUnits ?? 2, now);
  return (
    <dl className="grid gap-4 medium:grid-cols-2 large:grid-cols-3">
      <Fact label={T.currency} value={currencyLabel(currency, currencies)} />
      <Fact label={T.otherCurrencies} value={otherCurrencies.length === 0 ? T.noOthers : otherCurrencies.map((code) => currencyLabel(code, currencies)).join(', ')} />
      <Fact label={region.timeZones.length === 1 ? T.timeZone : T.timeZones} value={region.timeZones.join(', ')} />
      <Fact label={T.measurementSystem} value={T.systems[region.measurementSystem]} />
      <Fact label={T.weekStart} value={`${T.weekStarts[region.weekStart]} · ${T.clockCycles[region.clockCycle]}`} />
      <Fact label={`${T.sample} (${region.formatLocale})`} value={`${sample.date} · ${sample.money}`} />
    </dl>
  );
}

/** Lo regional del país en su ficha (D-068): se consulta con `geo.read` y se cambia con `geo.approve`, como su escalera territorial. */
export function CountryRegionSection({ country }: { readonly country: Country }) {
  const session = useMdmSession();
  const currencies = useQuery(currencyQueries.all(useMdmGateway()));
  const [editing, setEditing] = useState(false);
  const items = currencies.data?.items ?? [];
  return (
    <section aria-labelledby="country-region-heading" className="flex flex-col gap-3 rounded-md border border-outline-variant p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="country-region-heading" className="text-title-large">{T.heading}</h2>
        {session.can('geography.approve') && currencies.isSuccess && (
          <Button variant="outlined" onClick={() => setEditing(true)}>{country.region === null ? T.define : T.change}</Button>
        )}
      </div>
      <p className="text-body-medium text-on-surface-variant">{T.intro}</p>
      {currencies.isError ? <LoadError subject={T.loadingCurrencies} error={currencies.error} onRetry={() => void currencies.refetch()} /> : <RegionDetails country={country} currencies={items} />}
      {editing && <CountryRegionSheet country={country} currencies={items} onClose={() => setEditing(false)} />}
    </section>
  );
}

function CountryRegionSheet({ country, currencies, onClose }: { readonly country: Country; readonly currencies: readonly Currency[]; readonly onClose: () => void }) {
  const gateway = useMdmGateway();
  const cache = useCountryCache(country.alpha2);
  const snackbar = useSnackbar();
  const formId = useId();
  const [version, setVersion] = useState(country.region?.version ?? null);
  const [reloading, setReloading] = useState(false);
  const [initial] = useState(() => draftOfRegion(country.region));
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<CountryRegionField, string>>>({});
  const id = (field: CountryRegionField): string => `${formId}-${field}`;

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    const issues = regionIssues(draft);
    setErrors({
      ...(issues.currency === undefined ? {} : { currency: T.issues.currency }),
      ...(issues.timeZone === undefined ? {} : { timeZone: T.issues.timeZone }),
      ...(issues.formatLocale === undefined ? {} : { formatLocale: issues.formatLocale === 'locale' ? T.issues.locale : T.issues.formatLocale }),
    });
    if (Object.keys(issues).length > 0) return { kind: 'invalid' };
    const outcome = await attemptWrite(() => gateway.saveCountryRegion(country.alpha2, toCountryRegionInput(draft), version));
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    if (outcome.kind !== 'saved') {
      logProblem('CO-07', outcome.error);
      return { kind: 'failed', error: outcome.error };
    }
    await cache.afterWrite();
    snackbar.show({ text: T.saved(country.officialName) });
    onClose();
    return { kind: 'idle' };
  });

  async function reload(keepDraft: boolean): Promise<void> {
    setReloading(true);
    const fresh = await cache.reload(country.alpha2);
    setReloading(false);
    if (fresh === null) return;
    setVersion(fresh.region?.version ?? null);
    if (!keepDraft) setDraft(draftOfRegion(fresh.region));
    submit.dismiss();
  }

  function change(patch: Partial<CountryRegionDraft>): void {
    setDraft((previous) => ({ ...previous, ...patch }));
    setErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([field]) => !Object.hasOwn(patch, field))));
  }

  // Se ofrecen las activas y las que el país ya tenía, aunque después se desactivaran.
  const offered = currencies.filter((item) => item.isActive || item.code === draft.currency || draft.otherCurrencies.includes(item.code)).map((item) => ({ id: item.code, name: currencyLabel(item.code, currencies) }));
  const zones = timeZoneOptions([draft.timeZone, ...draft.otherTimeZones]).map((zone) => ({ id: zone, name: zone }));
  const summary = CHECKED_REGION_FIELDS.flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: id(field), message }];
  });
  const entries = <K extends string>(names: Readonly<Record<K, string>>) => Object.entries<string>(names).map(([key, name]) => ({ id: key, name }));

  return (
    <FormSheet
      title={T.defineTitle(country.officialName)}
      formId={formId}
      submitLabel={T.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={JSON.stringify(draft) !== JSON.stringify(initial)}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} onReload={() => void reload(true)} onDiscard={() => void reload(false)} reloading={reloading} conflictText={T.conflict} context={{ notFoundSubject: 'el país' }} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <SelectField fieldId={id('currency')} data-autofocus="" label={T.currency} required help={T.currencyHelp} emptyText={T.choose} value={draft.currency} options={offered} error={errors.currency} onChange={(event) => change({ currency: event.target.value })} />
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
