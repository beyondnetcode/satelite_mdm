import { Button, LoadingBar, Skeleton, formatCivilDate, useDocumentTitle } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { geoCatalogQueries, useSourceCache } from '../../../application/geo-catalog-writes.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { BackLink } from '../../common/BackLink.tsx';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { GEO_SOURCES_PATH, MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { FichaLoadError, LicenseLink, RedistributionTag } from './CatalogTags.tsx';
import { SourceDialogs, type SourceDialogState } from './SourcesPage.tsx';
import { SOURCE_FICHA_TEXTS as F, SOURCE_TEXTS as T } from './texts.ts';

function Item({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div>
      <dt className="text-label-medium text-on-surface-variant">{label}</dt>
      <dd className="text-body-large break-words">{children}</dd>
    </div>
  );
}

/**
 * Ficha de una fuente (P-GEO-15, SL-03): su licencia completa y, con `geo.approve`, «Cambiar licencia». Un código que
 * no existe es la página no encontrada, con la vuelta a la lista.
 */
export function SourceDetailPage() {
  const { sourceCode = '' } = useParams();
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const cache = useSourceCache();
  const result = useQuery({ ...geoCatalogQueries.source(gateway, session.role, sourceCode), enabled: sourceCode.length > 0 });
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const host = useDialogHost<SourceDialogState>(fallback, result.dataUpdatedAt);
  useDocumentTitle(result.data === undefined ? T.title : `Fuente ${result.data.code}`, MDM_TITLE_SUFFIX);

  if (result.isError) {
    return <FichaLoadError error={result.error} subject={T.loading} backTo={GEO_SOURCES_PATH} backLabel={T.backToList} notFound={T.notFound} onRetry={() => void result.refetch()} />;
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

  const source = result.data;
  return (
    <div className="flex flex-col gap-5">
      <BackLink to={GEO_SOURCES_PATH}>{T.backToList}</BackLink>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 ref={heading} tabIndex={-1} translate="no" className="text-headline-small outline-none">
            {source.code}
          </h1>
          <p className="text-body-medium text-on-surface-variant">{source.authority}</p>
          <span>
            <RedistributionTag value={source.redistribution} size="regular" />
          </span>
        </div>
        {session.can('geography.approve') && (
          <Button
            variant="outlined"
            onClick={(event) => {
              const trigger = event.currentTarget;
              host.open({ kind: 'license', source }, () => (trigger.isConnected ? trigger : null));
            }}
          >
            {T.changeLicense}
          </Button>
        )}
      </header>
      <section aria-labelledby="source-license-heading" className="flex flex-col gap-3 rounded-md border border-outline-variant p-4">
        <h2 id="source-license-heading" className="text-title-large">
          Licencia
        </h2>
        <dl className="grid gap-3 medium:grid-cols-2">
          <Item label={F.licenseName}>
            <LicenseLink name={source.licenseName} url={source.licenseUrl} />
          </Item>
          <Item label={F.licenseUrl}>{source.licenseUrl ?? F.none}</Item>
          <Item label={F.attribution}>{source.attributionText ?? F.none}</Item>
          <Item label={F.confirmedOn}>{source.confirmedOn === null ? T.notConfirmed : formatCivilDate(source.confirmedOn)}</Item>
          <Item label={F.evidence}>{source.evidenceRef ?? F.none}</Item>
        </dl>
      </section>
      {host.dialog !== null && <SourceDialogs dialog={host.dialog} takenCodes={[]} cache={cache} onClose={host.close} />}
    </div>
  );
}
