import { Icon, joinClasses } from '@suite/ui';
import { COMPOSER_TEXTS as T } from './composer-texts.ts';

export const STEP_IDS = ['connection', 'dataset', 'delivery', 'review'] as const;
export type StepId = (typeof STEP_IDS)[number];
export type StepState = 'pending' | 'done' | 'wrong';

interface StepNavigationProps {
  readonly steps: ReadonlyArray<{ readonly id: StepId; readonly state: StepState }>;
  readonly current: StepId;
  readonly onStep: (step: StepId) => void;
}

/** Dónde se está, qué falta y qué hay por corregir; cualquier paso se puede abrir en cualquier momento. */
export function StepNavigation({ steps, current, onStep }: StepNavigationProps) {
  return (
    <nav aria-label={T.steps}>
      <ol className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {steps.map(({ id, state }, index) => {
          const active = id === current;
          return (
            <li key={id} className="flex shrink-0 items-center gap-2">
              {index > 0 && <span aria-hidden="true" className="h-px w-4 bg-outline-variant medium:w-8" />}
              <button
                type="button"
                aria-current={active ? 'step' : undefined}
                onClick={() => onStep(id)}
                className={joinClasses('state-layer focus-ring-inset flex min-h-12 cursor-pointer items-center gap-2 rounded-full px-2 text-title-small', active ? 'text-on-surface' : 'text-on-surface-variant')}
              >
                <StepMark number={index + 1} state={state} active={active} />
                {/* En teléfono solo se nombra el paso en el que se está; los demás quedan en su número. */}
                <span className={active ? undefined : 'sr-only medium:not-sr-only'}>{T.step[id]}</span>
                {state !== 'pending' && <span className="sr-only">{`: ${state === 'done' ? T.stepDone : T.stepWrong}`}</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function StepMark({ number, state, active }: { readonly number: number; readonly state: StepState; readonly active: boolean }) {
  if (state === 'wrong') return <Icon name="error" className="size-7 text-error" />;
  return (
    <span className={joinClasses('flex size-7 shrink-0 items-center justify-center rounded-full border text-label-medium tabular-nums', active ? 'border-primary bg-primary text-on-primary' : 'border-outline')}>
      {state === 'done' && !active ? <Icon name="check" className="size-4" /> : number}
    </span>
  );
}
