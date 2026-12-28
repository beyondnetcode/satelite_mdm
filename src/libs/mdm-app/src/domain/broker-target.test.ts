import { describe, expect, it } from 'vitest';
import { EMPTY_BROKER, areServers, destinationsOf, isDestination, isVirtualHost, normalizedBroker, serverAddresses, type BrokerTarget } from './broker-target.ts';

const TARGET: BrokerTarget = { ...EMPTY_BROKER, servers: 'k1.example.com:9093, k2.example.com:9093', user: ' mdm ', destination: 'erp.mdm' };

describe('bróker del tenant (PADR-SSM-008 v0.3.0)', () => {
  it('solo admite servidores públicos con su puerto; RabbitMQ, uno', () => {
    expect(serverAddresses('k1.example.com:9093, k2.example.com:9094')).toEqual([
      { host: 'k1.example.com', port: 9093 },
      { host: 'k2.example.com', port: 9094 },
    ]);
    expect(areServers('kafka', TARGET.servers)).toBe(true);
    expect(areServers('rabbitmq', TARGET.servers)).toBe(false);
    // Esta máquina, solo con el borde de demostración.
    expect([areServers('kafka', '127.0.0.1:59192'), areServers('kafka', '127.0.0.1:59192', true)]).toEqual([false, true]);
    for (const servers of ['', 'k1.example.com', 'k1.example.com:0', 'k1.example.com:70000', 'localhost:9092', 'kafka:9092', '10.0.0.1:9092', '2130706433:9092', 'k.internal:9092', 'https://k.example.com:9093', 'a:b@k.example.com:9093', 'k".example.com:9093', 'k1.example.com:9093,']) {
      expect(areServers('kafka', servers), servers).toBe(false);
    }
  });

  it('el destino es un nombre que se puede escribir sin riesgo en el código', () => {
    expect(isDestination('kafka', 'erp.mdm_organization-1')).toBe(true);
    for (const name of ['', '.', '..', 'a b', 'a/b', 'a"b', 'x'.repeat(250)]) expect(isDestination('kafka', name), name).toBe(false);
    expect(isDestination('rabbitmq', 'erp/mdm:sedes')).toBe(true);
    for (const name of ['', 'amq.gen-1', 'a b', 'a"b', 'a\nb']) expect(isDestination('rabbitmq', name), name).toBe(false);
    expect(isVirtualHost('/')).toBe(true);
    expect(isVirtualHost('a"b')).toBe(false);
  });

  it('un destino para todo o uno por entidad, sin repetir', () => {
    expect(destinationsOf(TARGET, ['businessPartner', 'site'])).toEqual(['erp.mdm']);
    expect(destinationsOf({ ...TARGET, separate: true, destinations: { businessPartner: 'a', site: 'b' } }, ['businessPartner', 'site'])).toEqual(['a', 'b']);
    expect(destinationsOf({ ...TARGET, separate: true, destinations: { businessPartner: 'a', site: 'a' } }, ['businessPartner', 'site'])).toEqual(['a']);
  });

  it('al guardar quita lo del otro bróker y los destinos de entidades que ya no se ven', () => {
    const separate: BrokerTarget = { ...TARGET, virtualHost: 'erp', separate: true, destinations: { businessPartner: 'a', site: 'b' } };
    expect(normalizedBroker('kafka', separate, ['site'])).toEqual({ ...EMPTY_BROKER, servers: 'k1.example.com:9093,k2.example.com:9093', user: 'mdm', separate: true, destinations: { site: 'b' } });
    expect(normalizedBroker('rabbitmq', { ...separate, mechanism: 'PLAIN' }, []).mechanism).toBe('SCRAM-SHA-512');
  });
});
