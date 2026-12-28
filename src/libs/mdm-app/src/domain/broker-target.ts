import type { Entity } from './connection-catalog.ts';

/**
 * El bróker del propio tenant al que MDM entrega los cambios (PADR-SSM-008 v0.3.0, propuesta): el tenant dice dónde está, con qué
 * usuario se entra y en qué topic o cola se deja cada mensaje. Es un destino externo, no un bus de la suite: MDM solo escribe en él.
 */
export const BROKERS = ['kafka', 'rabbitmq'] as const;
export type Broker = (typeof BROKERS)[number];

export const MECHANISMS = ['SCRAM-SHA-512', 'SCRAM-SHA-256', 'PLAIN'] as const;
export type Mechanism = (typeof MECHANISMS)[number];

export interface BrokerTarget {
  /** `host:puerto`; Kafka admite varios separados por comas. */
  readonly servers: string;
  /** Con qué usuario entra MDM. La contraseña no está aquí: solo se escribe, y el prototipo no la guarda. */
  readonly user: string;
  /** Solo Kafka. */
  readonly mechanism: Mechanism;
  /** Solo RabbitMQ. */
  readonly virtualHost: string;
  /** Un destino por entidad o el mismo para todas. */
  readonly separate: boolean;
  readonly destination: string;
  readonly destinations: Readonly<Partial<Record<Entity, string>>>;
}

export const EMPTY_BROKER: BrokerTarget = { servers: '', user: '', mechanism: 'SCRAM-SHA-512', virtualHost: '/', separate: false, destination: '', destinations: {} };

const PRIVATE_HOST = /^(localhost|.*\.localhost|.*\.local|.*\.internal|\[.*\]|[\d.]+)$/i;

/** Un nombre de Internet: ni direcciones IP ni nombres de red interna. */
export function isPublicHost(host: string): boolean {
  return host.includes('.') && !PRIVATE_HOST.test(host);
}

/** Esta misma máquina: solo vale con el borde de demostración, que entrega aquí. */
export const isLoopbackHost = (host: string): boolean => /^(127\.0\.0\.1|localhost)$/i.test(host);

export interface ServerAddress {
  readonly host: string;
  readonly port: number;
}

const HOST = /^[a-z\d]([a-z\d-]*[a-z\d])?(\.[a-z\d]([a-z\d-]*[a-z\d])?)+$/i;

const isPort = (port: string): boolean => /^\d{1,5}$/.test(port) && Number(port) >= 1 && Number(port) <= 65_535;

/** Las direcciones escritas; `null` si alguna no es `host:puerto` público. */
export function serverAddresses(servers: string, local = false): readonly ServerAddress[] | null {
  const addresses = servers.split(',').map((server) => {
    const [host = '', port = '', ...rest] = server.trim().split(':');
    const reachable = (HOST.test(host) && isPublicHost(host)) || (local && isLoopbackHost(host));
    const valid = rest.length === 0 && reachable && isPort(port);
    return valid ? { host, port: Number(port) } : null;
  });
  return addresses.every((address) => address !== null) ? addresses : null;
}

export function areServers(broker: Broker, servers: string, local = false): boolean {
  const addresses = serverAddresses(servers, local);
  return addresses !== null && (broker === 'kafka' || addresses.length === 1);
}

export function isVirtualHost(value: string): boolean {
  return /^[\w./-]{1,255}$/.test(value);
}

/** Un topic según las reglas de Kafka, o una cola de RabbitMQ que no use el prefijo reservado `amq.`. */
export function isDestination(broker: Broker, name: string): boolean {
  if (broker === 'kafka') return /^[\w.-]{1,249}$/.test(name) && name !== '.' && name !== '..';
  return /^[\w.:/-]{1,255}$/.test(name) && !name.startsWith('amq.');
}

/** Dónde se deja cada mensaje de una entidad. */
export function destinationOf(target: BrokerTarget, entity: Entity): string {
  return target.separate ? (target.destinations[entity] ?? '') : target.destination;
}

/** Los destinos de unas entidades, sin repetir. */
export function destinationsOf(target: BrokerTarget, entities: readonly Entity[]): readonly string[] {
  return [...new Set(entities.map((entity) => destinationOf(target, entity)))];
}

/** Lo que se guarda, sin lo que no aplica al bróker elegido ni a las entidades visibles. */
export function normalizedBroker(broker: Broker, target: BrokerTarget, entities: readonly Entity[]): BrokerTarget {
  return {
    servers: target.servers.split(',').map((server) => server.trim()).join(','),
    user: target.user.trim(),
    mechanism: broker === 'kafka' ? target.mechanism : EMPTY_BROKER.mechanism,
    virtualHost: broker === 'rabbitmq' ? target.virtualHost : EMPTY_BROKER.virtualHost,
    separate: target.separate,
    destination: target.separate ? '' : target.destination,
    destinations: target.separate ? Object.fromEntries(entities.map((entity) => [entity, destinationOf(target, entity)])) : {},
  };
}
