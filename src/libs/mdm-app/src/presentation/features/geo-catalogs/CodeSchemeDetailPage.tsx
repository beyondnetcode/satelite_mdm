import { Button, LoadingBar, Skeleton, useDocumentTitle } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef, type MouseEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useCountryName } from '../../../application/countries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { geoCatalogQueries, useCodeSchemeCache } from '../../../application/geo-catalog-writes.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { BackLink } from '../../common/BackLink.tsx';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { CODE_SCHEMES_PATH, MDM_TITLE_SUFFIX, geoSourcePath } from '../../mdm-roots.ts';
import { CodeSchemeStatusTag, FichaLoadError } from './CatalogTags.tsx';
import { CodeSchemeDialogs, type CodeSchemeDialogState } from './CodeSchemesPage.tsx';
import { CODE_SCHEME_FICHA_TEXTS as F, CODE_SCHEME_TEXTS as T, PREFIX_RULE_LABEL, placeTypesText } from './texts.ts';

function Item({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div>
      <dt className="text-label-medium text-on-surface-variant">{label}</dt>
      <dd className="text-body-large break-words">{children}</dd>
    </div>
  );
}

/**
 * Ficha de un esquema de código (P-GEO-14, SC-03): todos sus datos y, con `geo.approve`, «Editar» y «Desactivar» o
 * «Reactivar». Un código que no existe es la página no encontrada, con la vuelta a la lista.
 */
export function CodeSchemeDetailPage() {
  const { schemeCode = '' } = useParams();
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const cache = useCodeSchemeCache();
  const countryNameOf = useCountryName();
  const result = useQuery({ ...geoCatalogQueries.codeScheme(gateway, session.role, schemeCode), enabled: schemeCode.length > 0 });
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const host = useDialogHost<CodeSchemeDialogState>(fallback, result.dataUpdatedAt);
  useDocumentTitle(result.data?.name ?? T.title, MDM_TITLE_SUFFIX);

  if (result.isError) {
    return <FichaLoadError error={result.error} subject={T.loading} backTo={CODE_SCHEMES_PATH} backLabel={T.backToList} notFound={T.notFound} onRetry={() => void result.refetch()} />;
  }
  if (result.data === undefined) {
    return (
      <div className="flex flex-col gap-3">
        <LoadingBar subject={T.loading} />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const scheme = result.data;
  const canMaintain = session.can('geography.approve');
  const open = (dialog: CodeSchemeDialogState) => (event: MouseEvent<HTMLButtonElement>) => {
    const trigger = event.currentTarget;
    host.open(dialog, () => (trigger.isConnected ? trigger : null));
  };
  return (
    <div className="flex flex-col gap-5">
      <BackLink to={CODE_SCHEMES_PATH}>{T.backToList}</BackLink>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 ref={heading} tabIndex={-1} className="text-headline-small outline-none">
            {scheme.name}
          </h1>
          <p translate="no" className="text-body-medium text-on-surface-variant">
            {scheme.code}
          </p>
          <span>
            <CodeSchemeStatusTag isActive={scheme.isActive} size="regular" />
          </span>
        </div>
        {canMaintain && (
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outlined" onClick={open({ kind: 'edit', scheme })}>
              {T.edit}
            </Button>
            <Button variant="text" onClick={open({ kind: 'toggle', scheme, action: scheme.isActive ? 'deactivate' : 'activate' })}>
              {scheme.isActive ? T.deactivate : T.activate}
            </Button>
          </div>
        )}
      </header>
      <section aria-labelledby="code-scheme-data-heading" className="flex flex-col gap-3 rounded-md border border-outline-variant p-4">
        <h2 id="code-scheme-data-heading" className="text-title-large">
          Datos del esquema
        </h2>
        <dl className="grid gap-3 medium:grid-cols-2">
          <Item label={F.authority}>{scheme.authority}</Item>
          <Item label={F.country}>{scheme.countryCode === null ? T.global : countryNameOf(scheme.countryCode)}</Item>
          <Item label={F.appliesTo}>{placeTypesText(scheme.appliesTo)}</Item>
          <Item label={F.valuePattern}>
            <code translate="no" className="break-all">
              {scheme.valuePattern}
            </code>
          </Item>
          <Item label={F.maxLength}>
            <span className="tabular-nums">{scheme.maxLength}</span>
          </Item>
          <Item label={F.prefixRule}>{PREFIX_RULE_LABEL[scheme.prefixRule]}</Item>
          <Item label={F.canonical}>{scheme.isCanonical ? T.yes : T.no}</Item>
          <Item label={F.defaultSource}>
            <Link to={geoSourcePath(scheme.defaultSourceCode)} translate="no" className="text-primary underline underline-offset-4">
              {scheme.defaultSourceCode}
            </Link>
          </Item>
          <Item label={F.codeCount}>
            <span className="tabular-nums">{scheme.codeCount}</span>
          </Item>
          {scheme.description !== null && <Item label={F.description}>{scheme.description}</Item>}
        </dl>
      </section>
      {host.dialog !== null && <CodeSchemeDialogs dialog={host.dialog} takenCodes={[]} cache={cache} onClose={host.close} />}
    </div>
  );
}
