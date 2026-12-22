import type { ConnectionDraft, DraftProblem } from '../../../domain/data-connection.ts';

/** Lo que recibe cada paso del formulario de una conexión. */
export interface StepProps {
  readonly draft: ConnectionDraft;
  readonly onDraft: (draft: ConnectionDraft) => void;
  readonly error: (problem: DraftProblem) => string | undefined;
}
