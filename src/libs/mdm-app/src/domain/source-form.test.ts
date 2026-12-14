import { describe, expect, it } from 'vitest';
import { EMPTY_SOURCE_DRAFT, isWebUrl, toRegisterSourceRequest, toUpdateCountryRequest, toUpdateLicenseRequest, validateCountryNames, validateLicense, validateNewSource, type LicenseDraft } from './source-form.ts';

const LICENSE: LicenseDraft = { licenseName: 'Uso interno', licenseUrl: '', redistribution: 'InternalOnly', attributionText: '', confirmedOn: '', evidenceRef: '' };

describe('formularios de fuente y licencia (D-GEO-17, D-GEO-18)', () => {
  it('nueva fuente: obligatorios, formato y repetición del código, URL web; el cuerpo normaliza y vacía en null', () => {
    expect(validateNewSource(EMPTY_SOURCE_DRAFT, [])).toEqual({ code: { kind: 'required' }, authority: { kind: 'required' }, licenseName: { kind: 'required' } });
    const draft = { code: 'indec ar', authority: 'INDEC', licenseName: 'Uso interno', licenseUrl: '', attributionText: ' ' };
    expect(validateNewSource(draft, [])).toEqual({});
    expect(validateNewSource({ ...draft, code: 'inei' }, ['INEI'])).toEqual({ code: { kind: 'taken' } });
    expect(validateNewSource({ ...draft, code: '1A' }, [])).toEqual({ code: { kind: 'code_format' } });
    expect(validateNewSource({ ...draft, licenseUrl: 'javascript:alert(1)' }, [])).toEqual({ licenseUrl: { kind: 'url_invalid' } });
    expect(toRegisterSourceRequest(draft)).toEqual({ code: 'INDEC_AR', authority: 'INDEC', licenseName: 'Uso interno', licenseUrl: null, attributionText: null });
  });

  it('solo pinta como enlace una URL http o https', () => {
    expect(isWebUrl('https://unlocode.unece.org/terms')).toBe(true);
    expect(isWebUrl('http://example.org')).toBe(true);
    expect(isWebUrl('javascript:alert(1)')).toBe(false);
    expect(isWebUrl('ftp://example.org')).toBe(false);
    expect(isWebUrl('terms.html')).toBe(false);
  });

  it('licencia: redistribuible exige fecha y evidencia; la fecha no puede ser futura; el cuerpo vacía en null', () => {
    expect(validateLicense(LICENSE, '2026-11-04')).toEqual({});
    expect(validateLicense({ ...LICENSE, redistribution: 'Redistributable' }, '2026-11-04')).toEqual({ confirmedOn: { kind: 'evidence_required' }, evidenceRef: { kind: 'evidence_required' } });
    expect(validateLicense({ ...LICENSE, confirmedOn: '2026-11-05' }, '2026-11-04')).toEqual({ confirmedOn: { kind: 'date_future' } });
    const ready = { ...LICENSE, redistribution: 'Redistributable' as const, confirmedOn: '2026-11-03', evidenceRef: 'Correo' };
    expect(validateLicense(ready, '2026-11-04')).toEqual({});
    expect(toUpdateLicenseRequest(ready)).toEqual({ licenseName: 'Uso interno', licenseUrl: null, redistribution: 'Redistributable', attributionText: null, confirmedOn: '2026-11-03', evidenceRef: 'Correo' });
  });

  it('nombre del país (D-GEO-19): oficial obligatorio; inglés vacío lo quita', () => {
    expect(validateCountryNames({ officialName: ' ', englishName: '' })).toEqual({ officialName: { kind: 'required' } });
    expect(validateCountryNames({ officialName: 'Chile', englishName: 'x'.repeat(201) })).toEqual({ englishName: { kind: 'too_long', max: 200 } });
    expect(toUpdateCountryRequest({ officialName: ' Chile ', englishName: '' })).toEqual({ officialName: 'Chile', englishName: null });
  });
});
