import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MdmProblemError, type MdmGateway } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

/**
 * Conformidad simulador/API (O20, G-766, G-578): ejecuta contra el simulador los MISMOS casos que la API real
 * ejecuta en `SimulatorConformanceTest.cs` (docs/03-construccion/casos-conformidad-mdm.json). Si el simulador
 * difiere de la API en un caso, falla aquí; la API es la verdad.
 */

interface Check {
  readonly path: string;
  readonly equals?: unknown;
  readonly includes?: unknown;
  readonly length?: number;
}

interface Step {
  readonly op: string;
  readonly args: readonly unknown[];
  readonly save?: string;
  readonly expect: { readonly ok?: true; readonly status?: number; readonly code?: string; readonly field?: string };
  readonly check?: readonly Check[];
}

interface Case {
  readonly id: string;
  readonly title: string;
  readonly pending: { readonly side: 'mock' | 'api' | 'both'; readonly gap: string; readonly reason: string } | null;
  readonly steps: readonly Step[];
}

const FILE = resolve(import.meta.dirname, '../../../../docs/03-construccion/casos-conformidad-mdm.json');
const SUITE = JSON.parse(readFileSync(FILE, 'utf8')) as { readonly version: number; readonly cases: readonly Case[] };

let counter = 0;

/** Sufijo único: mayúsculas y dígitos (cabe en un código de Party). */
function uniqueSuffix(): string {
  counter += 1;
  return `K${String(counter).padStart(4, '0')}`;
}

function eightDigits(): string {
  counter += 1;
  return String(40_000_000 + counter);
}

type Saved = Record<string, unknown>;

function lookup(saved: Saved, reference: string): unknown {
  return reference.split('.').reduce<unknown>((value, key) => (typeof value === 'object' && value !== null ? (value as Saved)[key] : undefined), saved);
}

/** Sustituye `{u}`, `{n8}` y `{"$": "a.version"}` en los argumentos de un paso. */
function resolveValue(value: unknown, saved: Saved, suffix: string): unknown {
  if (typeof value === 'string') return value.replaceAll('{u}', suffix).replaceAll('{n8}', () => eightDigits());
  if (Array.isArray(value)) return value.map((item) => resolveValue(item, saved, suffix));
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>;
    if (typeof record.$ === 'string' && Object.keys(record).length === 1) return lookup(saved, record.$);
    return Object.fromEntries(Object.entries(record).map(([key, item]) => [key, resolveValue(item, saved, suffix)]));
  }
  return value;
}

/** «items.code» sobre un arreglo es la lista de los `code` de sus elementos. */
function pick(value: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => {
    if (Array.isArray(current)) return current.map((item: unknown) => (item as Saved)[key]);
    return typeof current === 'object' && current !== null ? (current as Saved)[key] : undefined;
  }, value);
}

function runCheck(result: unknown, check: Check, suffix: string): void {
  const actual = pick(result, check.path);
  if (check.equals !== undefined) expect(actual, check.path).toEqual(resolveValue(check.equals, {}, suffix));
  if (check.includes !== undefined) expect(actual, check.path).toContain(resolveValue(check.includes, {}, suffix));
  if (check.length !== undefined) expect(actual as readonly unknown[], check.path).toHaveLength(check.length);
}

async function call(gateway: MdmGateway, op: string, args: readonly unknown[]): Promise<unknown> {
  const method = (gateway as unknown as Record<string, unknown>)[op];
  if (typeof method !== 'function') throw new Error(`El simulador no tiene la operación ${op}`);
  return await (method as (...values: unknown[]) => Promise<unknown>).apply(gateway, [...args]);
}

async function runStep(gateway: MdmGateway, step: Step, saved: Saved, suffix: string): Promise<void> {
  const args = step.args.map((arg) => resolveValue(arg, saved, suffix));
  const outcome = await call(gateway, step.op, args).then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );
  if (step.expect.ok === true) {
    expect(outcome.ok, `${step.op} debía salir bien: ${outcome.ok ? '' : String(outcome.error)}`).toBe(true);
    if (outcome.ok) {
      if (step.save !== undefined) saved[step.save] = outcome.value;
      for (const check of step.check ?? []) runCheck(outcome.value, check, suffix);
    }
    return;
  }
  expect(outcome.ok, `${step.op} debía fallar con ${String(step.expect.status)} ${String(step.expect.code)}`).toBe(false);
  if (outcome.ok) return;
  expect(outcome.error).toBeInstanceOf(MdmProblemError);
  if (!(outcome.error instanceof MdmProblemError)) return;
  expect({ status: outcome.error.problem.status, code: outcome.error.problem.code }).toEqual({ status: step.expect.status, code: step.expect.code });
  if (step.expect.field !== undefined) expect(Object.keys(outcome.error.problem.errors)).toEqual([step.expect.field]);
}

describe('conformidad simulador/API: los casos compartidos (docs/03-construccion/casos-conformidad-mdm.json)', () => {
  it('el archivo de casos es de la versión que este ejecutor entiende y trae los seis temas de O20', () => {
    expect(SUITE.version).toBe(1);
    const ids = SUITE.cases.map((item) => item.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'address.pais-desactivado',
        'geo.pais-sin-niveles',
        'address.ubigeo-en-pais-sin-escalera-de-ubigeo',
        'address.ubigeo-por-escalera-de-peru',
        'party.codigo-duplicado',
        'party.version-vieja',
        'party.busqueda-sin-tildes-ni-mayusculas',
      ]),
    );
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const item of SUITE.cases) {
    const pending = item.pending !== null && item.pending.side !== 'api';
    const run = pending ? it.skip : it;
    run(`${item.id}: ${item.title}${pending ? ` [pendiente, ${item.pending.gap}]` : ''}`, async () => {
      const gateway = new MockMdmGateway({ store: new MdmMockStore(), clock: fixedClock('2026-10-28'), actor: 'conformidad' });
      const saved: Saved = {};
      const suffix = uniqueSuffix();
      for (const step of item.steps) await runStep(gateway, step, saved, suffix);
    });
  }
});
