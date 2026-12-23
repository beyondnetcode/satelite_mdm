import { describe, expect, it } from 'vitest';
import { CATALOG, ENTITIES } from './connection-catalog.ts';
import type { EntityDataset } from './data-connection.ts';
import { EMPTY_DATABASE, ENGINES, databaseProblems } from './database-target.ts';
import { applyScript, projectionScript, removeScript, tableColumns, tableName, tableScript } from './projection-tables.ts';

const all = (entity: EntityDataset['entity']): EntityDataset => ({ entity, allFields: true, fields: [] });
const site: EntityDataset = { entity: 'site', allFields: false, fields: ['name', 'isPrincipal', 'address', 'closedAt'] };

describe('tablas de una proyección', () => {
  it('cada tabla lleva su Id propio, la referencia Parent<Entidad>MdmId y nombres en inglés sin repetir', () => {
    for (const entity of ENTITIES) {
      const names = tableColumns(all(entity)).map(({ name }) => name);
      expect(names.slice(0, 3)).toEqual(['Id', `Parent${CATALOG[entity].role === null ? CATALOG[entity].model : 'BusinessPartner'}MdmId`, 'SourceVersion']);
      expect(new Set(names.map((name) => name.toLowerCase())).size, entity).toBe(names.length);
      for (const name of names) expect(name).toMatch(/^[A-Z][A-Za-z\d]{0,62}$/);
    }
    expect(new Set(ENTITIES.map(tableName)).size).toBe(ENTITIES.length);
  });

  it('da una columna por campo elegido, con el tipo del motor', () => {
    expect(tableScript('postgresql', 'mdm', site)).toBe(`create table if not exists "mdm"."SiteProjection" (
  "Id" uuid default gen_random_uuid() not null,
  "ParentSiteMdmId" uuid not null,
  "SourceVersion" bigint not null,
  "Name" text not null,
  "IsPrincipal" boolean not null,
  "ClosedAt" timestamptz null,
  "Address" jsonb not null,
  "RemovedAt" timestamptz null,
  "SyncedAt" timestamptz default current_timestamp not null,
  constraint "PK_SiteProjection" primary key ("Id"),
  constraint "UQ_SiteProjection" unique ("ParentSiteMdmId")
);`);
    expect(tableScript('sqlserver', 'mdm', site)).toContain('[Address] nvarchar(max) not null check (isjson([Address]) = 1)');
    expect(tableScript('oracle', 'MDM', site)).toContain('"Name" varchar2(4000) null');
  });

  it('cada rol del socio de negocio tiene su tabla, y todas llevan la misma referencia para cruzarse', () => {
    const [customer, supplier] = [tableScript('postgresql', 'mdm', all('customer')), tableScript('postgresql', 'mdm', all('supplier'))];
    expect(customer).toContain('"mdm"."CustomerProjection"');
    expect(supplier).toContain('"mdm"."SupplierProjection"');
    for (const script of [customer, supplier]) expect(script).toMatch(/"ParentBusinessPartnerMdmId" uuid not null[^]*"RoleValidFrom" date not null,\n {2}"RoleValidTo" date null/);
  });

  it('crea el esquema donde el motor lo permite', () => {
    expect(projectionScript('sqlserver', 'erp', [site])).toMatch(/^if schema_id\(N'erp'\) is null exec/);
    expect(projectionScript('oracle', 'erp', [site])).toMatch(/^create table "erp"/);
  });

  it.each(ENGINES)('%s: aplica un cambio solo si su versión es mayor, y la asigna la última', (engine) => {
    const script = applyScript(engine, 'mdm', site);
    expect(script).toMatch(/SourceVersion\W+ [<>] /);
    expect(script).not.toMatch(/undefined|\bRemovedAt\W? as/);
    expect(removeScript(engine, 'mdm', site)).toContain('ParentSiteMdmId');
  });

  it('dice qué falta para entrar en la base y no admite un esquema con comillas', () => {
    expect(databaseProblems(EMPTY_DATABASE, true)).toEqual(['server', 'database', 'user', 'password']);
    const target = { ...EMPTY_DATABASE, server: 'db.example.com:5432', database: 'erp', user: 'mdm' };
    expect(databaseProblems(target, false)).toEqual([]);
    expect(databaseProblems({ ...target, schema: 'x"; drop' }, false)).toEqual(['schema']);
    expect(databaseProblems({ ...target, server: 'localhost:5432' }, false)).toEqual(['server']);
  });
});
