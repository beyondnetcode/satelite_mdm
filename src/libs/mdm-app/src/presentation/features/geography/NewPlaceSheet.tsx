import { EMPTY_PLACE_QUERY } from '@mdm/contracts';
import { useSnackbar } from '@suite/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { NewPlaceFields, PlaceFormNotices } from './NewPlaceFields.tsx';
import {
  clearFieldError,
  hasChanges,
  isEligibleParent,
  levelHint,
  parentOptions,
  retryPlaceLookups,
  submitPlace,
  usePlaceFormResources,
  type Draft,
  type Field,
  type FieldErrors,
} from './new-place-form.ts';
import { NEW_PLACE_TEXTS as N } from './texts.ts';

export function NewPlaceSheet({ onClose }: { readonly onClose: () => void }) {
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const queryClient = useQueryClient();
  const snackbar = useSnackbar();
  const navigate = useNavigate();
  const formId = useId();
  const [draft, setDraft] = useState<Draft>({
    type: 'AdministrativeDivision',
    parentId: '',
    officialName: '',
    code: '',
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [searchTerm, setSearchTerm] = useState('');
  const parents = useQuery({
    queryKey: ['mdm', session.role, 'geo', 'place-parents', searchTerm],
    queryFn: ({ signal }) => gateway.searchPlaces({
      ...EMPTY_PLACE_QUERY,
      name: searchTerm,
      statuses: ['Active'],
      pageSize: 100,
    }, { signal }),
    enabled: searchTerm.length >= 2,
  });
  const availableParents = useMemo(() => (parents.data?.items ?? []).filter(isEligibleParent), [parents.data]);
  const parent = availableParents.find((place) => place.id === draft.parentId);
  const { schema, schemes, level, scheme, setup, ready, loadError, levelLabel, codeHelp } = usePlaceFormResources({
    gateway,
    role: session.role,
    draft,
    parent,
    parentsReady: parents.isSuccess,
  });
  const dirty = hasChanges(draft);

  function update(field: Field, value: string): void {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => clearFieldError(current, field));
  }

  function searchParents(term: string): void {
    if (term.length < 2) return;
    setSearchTerm(term);
    setDraft((current) => ({ ...current, parentId: '' }));
    setErrors({});
  }

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    return submitPlace({
      draft,
      setup,
      ready,
      setErrors,
      saveContext: {
        gateway,
        session,
        queryClient,
        snackbar,
        navigate,
        onClose,
      },
    });
  });

  return (
    <FormSheet
      title={N.title}
      formId={formId}
      submitLabel={N.submit}
      onSubmit={submit.submit}
      pending={submit.pending}
      disabled={!ready}
      dirty={dirty}
      onClose={onClose}
      notices={
        <PlaceFormNotices
          state={submit.state}
          errors={errors}
          formId={formId}
          error={parents.error ?? loadError}
          onRetry={() => retryPlaceLookups({
            parents: () => parents.refetch(),
            schema: () => schema.refetch(),
            schemes: () => schemes.refetch(),
          }, parent !== undefined && draft.type === 'AdministrativeDivision')}
        />
      }
    >
      <NewPlaceFields
        formId={formId}
        draft={draft}
        errors={errors}
        parentOptions={parentOptions(availableParents)}
        levelLabel={levelLabel}
        levelHelp={levelHint(parent, level)}
        scheme={scheme}
        codeHelp={codeHelp}
        onChange={update}
        onParentSearch={searchParents}
        onParentChange={(parentId) => {
          setDraft((current) => ({ ...current, parentId }));
          setErrors({});
        }}
      />
    </FormSheet>
  );
}
