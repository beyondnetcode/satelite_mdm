import { MdmProblemError, hasProblemCode, type DangerousGoodsImportResult } from '@mdm/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useMdmGateway } from './gateway-context.ts';
import { LOGISTICS_KEY } from './logistics-queries.ts';

/**
 * Máquina de estados de la importación de las clases IMO en Excel (API-MDM-005 §3.9, DI-02 y DI-03), al modo de
 * `use-bulk-import` de `organizacion-ums` pero síncrona, como DI-03:
 *
 *   Eligiendo → Previsualizado → Aplicado
 *                    ├─ 409 preview_stale → Eligiendo (con el mismo archivo y el aviso) → Previsualizado…
 *                    └─ 422 import_invalid (D-1070, todo o nada) → Previsualizado con el informe del servidor, y el error
 *                       sube a quien llama: no se aplicó nada y nunca se anuncia «Importación aplicada».
 *
 * «Confirmar» solo existe tras una previsualización y envía su huella y su versión del catálogo. Los demás errores
 * (`422` del archivo, `403`, red) los recibe quien llama, que los explica sin perder el archivo elegido.
 */
export type DangerousGoodsImportPhase =
  | { readonly kind: 'choosing'; readonly file: File | null; readonly stale: boolean }
  | { readonly kind: 'previewed'; readonly file: File; readonly result: DangerousGoodsImportResult }
  | { readonly kind: 'applied'; readonly result: DangerousGoodsImportResult };

export type DangerousGoodsImportOutcome = { readonly kind: 'applied'; readonly result: DangerousGoodsImportResult } | { readonly kind: 'stale' };

export interface DangerousGoodsImport {
  readonly phase: DangerousGoodsImportPhase;
  /** Elige (o cambia) el archivo: vuelve a «Eligiendo» sin aviso. */
  readonly choose: (file: File | null) => void;
  /** DI-02: lanza el error del contrato si el servidor rechaza el archivo. */
  readonly preview: (file: File) => Promise<DangerousGoodsImportResult>;
  /** DI-03 con lo previsualizado. `stale`: el catálogo o el archivo cambiaron y hay que previsualizar otra vez. */
  readonly execute: () => Promise<DangerousGoodsImportOutcome>;
}

/** ¿Hay algo que aplicar? Sin filas nuevas ni con cambios, «Confirmar» no tiene sentido. */
export function hasChangesToApply(result: DangerousGoodsImportResult): boolean {
  return result.summary.created + result.summary.updated > 0;
}

export function useDangerousGoodsImport(): DangerousGoodsImport {
  const gateway = useMdmGateway();
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<DangerousGoodsImportPhase>({ kind: 'choosing', file: null, stale: false });

  async function preview(file: File): Promise<DangerousGoodsImportResult> {
    const result = await gateway.previewDangerousGoodsImport(file);
    setPhase({ kind: 'previewed', file, result });
    return result;
  }

  async function execute(): Promise<DangerousGoodsImportOutcome> {
    if (phase.kind !== 'previewed') return { kind: 'stale' };
    const { file, result } = phase;
    try {
      const applied = await gateway.executeDangerousGoodsImport({ file, expectedSha256: result.sha256, expectedCatalogVersion: result.catalogVersion });
      await queryClient.invalidateQueries({ queryKey: LOGISTICS_KEY });
      setPhase({ kind: 'applied', result: applied });
      return { kind: 'applied', result: applied };
    } catch (error: unknown) {
      const report = error instanceof MdmProblemError ? error.problem.dangerousGoodsImportReport : undefined;
      if (report !== undefined) setPhase({ kind: 'previewed', file, result: report });
      if (!hasProblemCode(error, 'logistics.dangerous_goods_import.preview_stale')) throw error;
      setPhase({ kind: 'choosing', file, stale: true });
      return { kind: 'stale' };
    }
  }

  return { phase, choose: (file) => setPhase({ kind: 'choosing', file, stale: false }), preview, execute };
}

/** DI-01: la plantilla con las filas actuales, para que la pantalla la entregue como descarga. */
export function useDangerousGoodsTemplate(): (signal?: AbortSignal) => Promise<Blob> {
  const gateway = useMdmGateway();
  return (signal) => gateway.downloadDangerousGoodsTemplate(signal === undefined ? undefined : { signal });
}
