import { areServers } from './broker-target.ts';

/**
 * La base del propio tenant donde vive su proyección (prototipo): él elige el motor y el esquema. Es un destino externo, como su bróker:
 * nunca una base de la suite.
 */
export const ENGINES = ['postgresql', 'sqlserver', 'mysql', 'oracle'] as const;
export type Engine = (typeof ENGINES)[number];

/** Dónde está la base del tenant y con qué usuario se entra. La contraseña no está aquí: el prototipo no la guarda. */
export interface DatabaseTarget {
  readonly engine: Engine;
  /** `host:puerto`. */
  readonly server: string;
  readonly database: string;
  readonly schema: string;
  readonly user: string;
}

export const EMPTY_DATABASE: DatabaseTarget = { engine: 'postgresql', server: '', database: '', schema: 'mdm', user: '' };
export const DEFAULT_PORTS: Readonly<Record<Engine, number>> = { postgresql: 5432, sqlserver: 1433, mysql: 3306, oracle: 1521 };

export type DatabaseProblem = 'server' | 'database' | 'schema' | 'user' | 'password';

/** Un nombre que vale sin comillas en los cuatro motores: así no puede cerrar las del script. */
export const isSchemaName = (name: string): boolean => /^[a-z]\w{0,29}$/i.test(name);

/** Lo que falta o está mal para entrar en la base. */
export function databaseProblems(target: DatabaseTarget, passwordMissing: boolean): readonly DatabaseProblem[] {
  const checks: ReadonlyArray<readonly [DatabaseProblem, boolean]> = [
    ['server', !areServers('rabbitmq', target.server)],
    ['database', !/^[\w.$-]{1,128}$/.test(target.database)],
    ['schema', !isSchemaName(target.schema)],
    ['user', target.user.trim() === ''],
    ['password', passwordMissing],
  ];
  return checks.filter(([, wrong]) => wrong).map(([problem]) => problem);
}

/** Las tablas de una conexión: en qué base y cuándo se crearon; `null` si aún no, o si el dataset cambió después. */
export interface ProjectionTables {
  readonly target: DatabaseTarget;
  readonly createdAt: string | null;
}

/** Lo guardado en el navegador puede ser viejo o ajeno. */
export function isProjectionTables(value: unknown): value is ProjectionTables {
  if (typeof value !== 'object' || value === null || !('target' in value) || !('createdAt' in value)) return false;
  const { target, createdAt } = value;
  if (typeof target !== 'object' || target === null) return false;
  const texts: Readonly<Record<string, unknown>> = { ...target };
  return ENGINES.some((engine) => engine === texts.engine) && ['server', 'database', 'schema', 'user'].every((key) => typeof texts[key] === 'string') && (createdAt === null || typeof createdAt === 'string');
}
