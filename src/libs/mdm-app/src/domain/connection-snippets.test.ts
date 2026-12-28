import { describe, expect, it } from 'vitest';
import { environmentText, languagesFor, snippet } from './connection-snippets.ts';
import { EMPTY_BROKER } from './broker-target.ts';
import { CATALOG, ENTITIES, entityFields } from './connection-catalog.ts';
import { EMPTY_DRAFT, type ConnectionTarget } from './data-connection.ts';

const WEBHOOK: ConnectionTarget = {
  ...EMPTY_DRAFT,
  id: 'con_1',
  tenantCode: 'DOUKAST',
  name: 'ERP',
  url: 'https://erp.example.com/avisos/mdm',
  datasets: [
    { entity: 'businessPartner', allFields: false, fields: ['code', 'status'] },
    { entity: 'site', allFields: false, fields: ['name'] },
  ],
};
const FEED: ConnectionTarget = { ...WEBHOOK, delivery: 'feed' };
const PLACEHOLDERS = { secret: '…', reader: 'lector', password: '***' };
const KAFKA: ConnectionTarget = { ...WEBHOOK, delivery: 'kafka', broker: { ...EMPTY_BROKER, servers: 'k1.example.com:9093,k2.example.com:9093', user: 'mdm', destination: 'erp.mdm' } };
const RABBIT: ConnectionTarget = {
  ...WEBHOOK,
  delivery: 'rabbitmq',
  broker: { ...EMPTY_BROKER, servers: 'rabbit.example.com:5671', user: 'mdm', virtualHost: 'erp', separate: true, destinations: { businessPartner: 'erp.org', site: 'erp.sites' } },
};
const API: ConnectionTarget = { ...WEBHOOK, consumption: 'api' };
const all = (draft: ConnectionTarget) => languagesFor(draft).map((language) => snippet(draft, language));

describe('ejemplos de uso de una conexión por lenguaje', () => {
  it('cURL no se ofrece para webhooks ni para un bróker', () => {
    expect(languagesFor(KAFKA)).not.toContain('curl');
    expect(languagesFor(RABBIT)).not.toContain('curl');
    expect(languagesFor(WEBHOOK)).toEqual(['csharp', 'typescript', 'javascript', 'python']);
    expect(languagesFor(FEED)).toContain('curl');
    expect(languagesFor(API)).toContain('curl');
  });

  it('las variables dependen de la clave: de firma, de cliente o de su bróker', () => {
    expect(environmentText(WEBHOOK, PLACEHOLDERS)).toBe('MDM_WEBHOOK_SECRET=…');
    expect(environmentText(API, PLACEHOLDERS)).toBe('MDM_CLIENT_ID=con_1\nMDM_CLIENT_SECRET=…');
    expect(environmentText(KAFKA, PLACEHOLDERS)).toBe('KAFKA_USER=lector\nKAFKA_PASSWORD=***');
    expect(environmentText(RABBIT, PLACEHOLDERS)).toBe('RABBITMQ_USER=lector\nRABBITMQ_PASSWORD=***');
  });

  it('todo receptor exige la clave, comprueba la firma en tiempo constante y rechaza lo que pasa de cinco minutos', () => {
    for (const code of all(WEBHOOK)) {
      expect(code).toContain('MDM_WEBHOOK_SECRET');
      expect(code).toMatch(/timingSafeEqual|FixedTimeEquals|compare_digest/);
      expect(code).toContain('300');
    }
    expect(snippet(WEBHOOK, 'csharp')).toContain('MapPost("/avisos/mdm"');
  });

  it('cada entidad visible tiene su consulta y su modelo, solo con sus campos elegidos', () => {
    for (const code of all(API)) {
      expect(code).toContain('/parties?fields=code,status"');
      expect(code).toContain('/establishments?fields=name"');
    }
    expect(snippet(API, 'csharp')).toContain('record Site(string Id, long Version, string Name);');
    expect(snippet(API, 'csharp')).toContain('record BusinessPartner(string Id, long Version, string Code, string Status);');
    expect(snippet(API, 'typescript')).toContain('  status: string;');
    expect(snippet(API, 'typescript')).not.toContain('legalName');
  });

  it('con todas las entidades y campos, cada una tiene su modelo y ninguna propiedad se llama como él', () => {
    const everything = { ...API, datasets: ENTITIES.map((entity) => ({ entity, allFields: true, fields: [] })) };
    for (const entity of ENTITIES) {
      expect(snippet(everything, 'csharp')).toContain(`record ${CATALOG[entity].model}(`);
      expect(snippet(everything, 'typescript')).toContain(`interface ${CATALOG[entity].model} {`);
      expect(entityFields(entity).map((field) => field.toLowerCase())).not.toContain(CATALOG[entity].model.toLowerCase());
    }
    expect(snippet(everything, 'csharp')).toContain('using System.Text.Json;');
    expect(snippet({ ...everything, delivery: 'feed', consumption: 'projection' }, 'python')).toContain('save_filling_site(change["data"])');
  });

  it('JavaScript no lleva tipos', () => {
    for (const draft of [WEBHOOK, FEED, KAFKA, RABBIT, API]) expect(snippet(draft, 'javascript')).not.toMatch(/interface |: string| as [A-Z{]|<T>|type Change/);
  });

  it('una entidad que no es visible no aparece en el código', () => {
    for (const draft of [WEBHOOK, FEED, KAFKA, RABBIT, API]) {
      for (const code of all({ ...draft, datasets: draft.datasets.slice(0, 1) })) expect(code).not.toMatch(/mdm\.sede|erp\.sedes|establishments|\bSite\b/);
    }
  });

  it('con Kafka lee de los servidores y el topic del tenant, cifrado, con su autenticación y su propio usuario', () => {
    for (const code of all(KAFKA)) {
      expect(code).toContain('"k1.example.com:9093,k2.example.com:9093"');
      expect(code.match(/"erp\.mdm"/g)).toHaveLength(1);
      expect(code).toMatch(/sasl_ssl|SaslSsl/);
      expect(code).toMatch(/SCRAM-SHA-512|ScramSha512/);
      expect(code).toContain('KAFKA_PASSWORD');
      expect(code).not.toContain('"mdm"');
    }
  });

  it('con RabbitMQ lee de sus colas, cifrado y comprobando el certificado, y confirma después de guardar', () => {
    for (const code of all(RABBIT)) {
      expect(code).toContain('"rabbit.example.com"');
      expect(code).toContain('5671');
      expect(code).toContain('"erp"');
      expect(code).toContain('"erp.org"');
      expect(code).toContain('"erp.sites"');
      expect(code).toMatch(/"amqps"|Enabled = true|create_default_context/);
      expect(code).toMatch(/[aA]pply(Async)?\([^]*(channel\.ack|BasicAckAsync|basic_ack)/);
    }
  });

  it('todo consumidor de cambios retira el registro que sale del dataset', () => {
    for (const draft of [WEBHOOK, FEED, KAFKA, RABBIT]) {
      for (const code of all(draft).filter((text) => !text.startsWith('TOKEN='))) {
        expect(code).toContain('mdm.site.removed');
        expect(code).toMatch(/removeSite|RemoveSiteAsync|remove_site/);
      }
    }
  });

  it('quien pregunta a MDM lee un Result: usa los datos solo si salió bien y, si no, muestra el código y su detalle', () => {
    for (const draft of [API, FEED]) {
      for (const code of all(draft)) {
        expect(code).toMatch(/isSuccess|IsSuccess/);
        expect(code).toMatch(/brokenRules|BrokenRules/);
        expect(code).toMatch(/transactionId|TransactionId/);
      }
      expect(snippet(draft, 'typescript')).toContain('type Result<T>');
    }
    for (const draft of [WEBHOOK, KAFKA, RABBIT]) for (const code of all(draft)) expect(code).not.toMatch(/isSuccess|IsSuccess/);
  });

  it('la consulta de cambios guarda el cursor', () => {
    expect(snippet(FEED, 'typescript')).toContain('await saveCursor(cursor)');
    expect(snippet(FEED, 'csharp')).toContain('await SaveCursorAsync(cursor)');
    expect(snippet(FEED, 'python')).toContain('save_cursor(cursor)');
  });
});
