import type { ClassifyPartyRequest, CreatedResponse, EndValidityRequest, WriteResult } from '@mdm/contracts';
import { CLASSIFICATION_SCHEMES } from './catalogs.ts';
import { addDays, overlaps } from './clock.ts';
import { checkReason, found, requireDate, requireOrderedValidity, requireText, writeParty, type MockContext, type PartyPart } from './context.ts';
import { conflict, unprocessable } from './errors.ts';
import type { ClassificationRecord, PartyRecord } from './store.ts';

/* Clasificación del socio de negocio (P-30, P-31; D-074): lo que es, con vigencia. Como mucho una vigente por esquema (`INV-PTY-35`). */

/** `422`: esquema y valor del catálogo C-37, activos. */
function checkCatalog(schemeCode: string, value: string): void {
  const scheme = CLASSIFICATION_SCHEMES.find((item) => item.code === schemeCode && item.isActive);
  if (scheme === undefined) return unprocessable('party.classification.scheme_unknown');
  if (!scheme.values.some((item) => item.code === value && item.isActive)) unprocessable('party.classification.value_unknown');
}

interface Candidate {
  readonly schemeCode: string;
  readonly value: string;
  readonly validFrom: string;
}

/**
 * Deja sitio a la nueva: termina la que choca el día anterior, o corrige su valor si empieza el mismo día (devuelve su id). Una
 * que empieza después no se reemplaza: `409`.
 */
function makeRoom(party: PartyRecord, candidate: Candidate, replacesCurrent: boolean): string | null {
  const clashes = (party.classifications ?? []).filter(
    (item) => item.schemeCode === candidate.schemeCode && overlaps({ from: item.validFrom, to: item.validTo }, { from: candidate.validFrom, to: null }),
  );
  if (clashes.length === 0) return null;
  const [clash] = clashes;
  if (!replacesCurrent || clash === undefined || clashes.length > 1 || clash.validFrom > candidate.validFrom) return conflict('party.classification.overlap');
  if (clash.validFrom === candidate.validFrom) {
    clash.value = candidate.value;
    clash.validTo = null;
    return clash.classificationId;
  }
  clash.validTo = addDays(candidate.validFrom, -1);
  return null;
}

/** P-30. */
export function classifyParty(context: MockContext, partyId: string, request: ClassifyPartyRequest, ifMatch: number): CreatedResponse {
  const candidate = {
    schemeCode: requireText('schemeCode', request.schemeCode, 50, 'scheme_code'),
    value: requireText('value', request.value, 50, 'classification_value'),
    validFrom: requireDate('validFrom', request.validFrom, context.clock.today()),
  };
  const { value: id, version } = writeParty(context, partyId, ifMatch, {
    validate: () => checkCatalog(candidate.schemeCode, candidate.value),
    apply: (party) => {
      const corrected = makeRoom(party, candidate, request.replacesCurrent);
      if (corrected !== null) return corrected;
      const classificationId = context.store.newId();
      party.classifications = [...(party.classifications ?? []), { classificationId, ...candidate, validTo: null }];
      return classificationId;
    },
  });
  return { id, version };
}

/** P-31: termina la clasificación en `validTo` (por defecto, hoy). */
export function endClassification(context: MockContext, part: PartyPart, request: EndValidityRequest, ifMatch: number): WriteResult {
  const today = context.clock.today();
  const validTo = requireDate('validTo', request.validTo, today);
  checkReason(request.reason);
  const classificationOf = (party: PartyRecord): ClassificationRecord => found((party.classifications ?? []).find((item) => item.classificationId === part.id));
  return writeParty(context, part.partyId, ifMatch, {
    locate: (party) => requireOrderedValidity(classificationOf(party).validFrom, validTo),
    apply: (party) => {
      const classification = classificationOf(party);
      if (classification.validTo !== null) conflict('party.classification.already_ended');
      classification.validTo = validTo;
    },
  });
}
