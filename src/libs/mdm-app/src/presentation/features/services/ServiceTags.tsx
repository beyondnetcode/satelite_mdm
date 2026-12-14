import type { ServiceUsageSummary, UsageStatus } from '@mdm/contracts';
import type { ServiceStateView } from '../../../domain/service-state.ts';
import type { MdmIconName } from '../../common/MdmIcon.tsx';
import { StatusTag, type TagTone } from '../../common/StatusTag.tsx';
import { STATE_TEXTS, SERVICES_TEXTS, USAGE_LABEL, USAGE_STATUS_LABEL } from './texts.ts';

interface Display {
  readonly tone: TagTone;
  readonly icon: MdmIconName;
  readonly text: string;
  /** Fecha que acompaña a «Fuera de vigencia». */
  readonly detail?: string;
}

/** Tabla de UI-MDM-003 §2: texto, tono e icono de cada estado visible. El estado nunca se lee solo por el color. */
export function serviceStateDisplay(view: ServiceStateView): Display {
  switch (view.kind) {
    case 'draft':
      return { tone: 'quiet', icon: 'edit_note', text: STATE_TEXTS.draft };
    case 'pending':
      return { tone: 'progress', icon: 'hourglass_top', text: STATE_TEXTS.pending };
    case 'active':
      return { tone: 'ready', icon: 'check_circle', text: STATE_TEXTS.active };
    case 'outOfValidity':
      return { tone: 'quiet', icon: 'schedule', text: STATE_TEXTS.outOfValidity, detail: view.when === 'starts' ? STATE_TEXTS.starts(view.date) : STATE_TEXTS.ended(view.date) };
    case 'blocked':
      return { tone: 'attention', icon: 'block', text: STATE_TEXTS.blocked };
    case 'discontinued':
      return { tone: 'outline', icon: 'cancel', text: STATE_TEXTS.discontinued };
    case 'discarded':
      return { tone: 'outline', icon: 'delete', text: STATE_TEXTS.discarded };
  }
}

/**
 * En las tablas (`stacked`) la fecha de «Fuera de vigencia» va debajo de la etiqueta, para que la columna no
 * desborde; en la cabecera de la ficha va en la propia etiqueta. Con `withDetail={false}` va solo el estado, sin
 * «empieza el…» ni «venció el…»: para tablas que ya muestran la vigencia en su columna (la sábana).
 */
export function ServiceStateTag({
  view,
  size = 'compact',
  stacked = false,
  withDetail = true,
}: {
  readonly view: ServiceStateView;
  readonly size?: 'compact' | 'regular';
  readonly stacked?: boolean;
  readonly withDetail?: boolean;
}) {
  const display = serviceStateDisplay(view);
  if (display.detail === undefined || !withDetail) return <StatusTag tone={display.tone} icon={display.icon} text={display.text} size={size} />;
  if (!stacked) return <StatusTag tone={display.tone} icon={display.icon} text={`${display.text} · ${display.detail}`} size={size} />;
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <StatusTag tone={display.tone} icon={display.icon} text={display.text} size={size} />
      <span className="text-body-small text-on-surface-variant">{display.detail}</span>
    </span>
  );
}

/** «Usos»: una etiqueta delineada por uso; el bloqueado, en tono de atención con «Compra bloqueada». */
export function UsageTags({ usages }: { readonly usages: ReadonlyArray<Pick<ServiceUsageSummary, 'kind' | 'status'>> }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {usages.map((usage) => {
        const label = USAGE_LABEL[usage.kind];
        return usage.status === 'Blocked' ? (
          <StatusTag key={usage.kind} tone="attention" icon="block" text={SERVICES_TEXTS.usageBlocked(label)} />
        ) : (
          <StatusTag key={usage.kind} tone="outline" icon="check" text={label} />
        );
      })}
    </span>
  );
}

/** Estado de un uso en su sección de la ficha. */
export function UsageStatusTag({ status }: { readonly status: UsageStatus }) {
  return status === 'Blocked' ? (
    <StatusTag tone="attention" icon="block" text={USAGE_STATUS_LABEL.Blocked} size="regular" />
  ) : (
    <StatusTag tone="ready" icon="check_circle" text={USAGE_STATUS_LABEL.Open} size="regular" />
  );
}
