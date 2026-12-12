import assert from 'node:assert/strict';
import {test} from 'node:test';
import {cpSync,mkdtempSync,appendFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import postgres from 'postgres';
import {drizzle} from 'drizzle-orm/postgres-js';
import {migrate} from 'drizzle-orm/postgres-js/migrator';
import {readMigrationFiles} from 'drizzle-orm/migrator';
import fixture from './fixtures/hk-linen-db-setup.cjs';

// Fixed disposable CI service. Never read app or production DB credentials.
const connection='postgres://postgres:local-hk-fixture-only@127.0.0.1:55438/hk_migration_ci';
const folder='drizzle/migrations';
const ledgerTime=1796707694176;
const ledgerHash='9667b9c32d0d922b3e7112632e55af68a4d1d01bafd9acf14c46a341e64e4c64';

test('tracked linen migration: Drizzle ledger, late failure rollback, successful installation and replay', {timeout:90000}, async()=>{
 const client=postgres(connection,{max:1,connect_timeout:5});
 const db=drizzle(client);
 const scratch=mkdtempSync(join(tmpdir(),'b25-hk-drizzle-'));
 try{
  const [identity]=await client`select current_database() as name,to_regclass('public.rooms') as rooms`;
  assert.equal(identity.name,'hk_migration_ci');assert.equal(identity.rooms,null,'fresh disposable service required');
  await client.unsafe(fixture.setupSql);
  await client`create schema drizzle`;
  await client`create table drizzle.__drizzle_migrations(id serial primary key,hash text not null,created_at bigint)`;
  await client`insert into drizzle.__drizzle_migrations(hash,created_at) values (${ledgerHash},${ledgerTime})`;
  const migrations=readMigrationFiles({migrationsFolder:folder});
  const pending=migrations.filter(m=>m.folderMillis>ledgerTime);
  assert.equal(pending.length,1,'only linen candidate may be pending');
  const [migration]=pending;
  const state=async()=> (await client`select to_regclass('public.hk_linen_inspections') as inspections,to_regclass('public.hk_linen_policy_config') as config,to_regprocedure('public.hk_linen_status(uuid)') as rpc,(select count(*)::int from drizzle.__drizzle_migrations) as ledger_count,(select count(*)::int from public.transactions) as transactions`)[0];
  const initial=await state();
  assert.equal(initial.inspections,null);assert.equal(initial.config,null);assert.equal(initial.rpc,null);
  assert.equal(initial.ledger_count,1);assert.equal(initial.transactions,0);
  cpSync(folder,scratch,{recursive:true});
  // Deliberate late failure after all reviewed DDL; the outer migration transaction must roll everything back.
  appendFileSync(join(scratch,'0023_housekeeping_linen_72h.sql'),'\n--> statement-breakpoint\nSELECT 1/0;\n');
  await assert.rejects(migrate(db,{migrationsFolder:scratch}),error=>{
   for(let e=error;e;e=e.cause) if(e.code==='22012'||/division by zero/i.test(e.message??''))return true;
   return false;
  });
  assert.deepEqual(await state(),initial,'DDL and ledger both rollback');
  await migrate(db,{migrationsFolder:folder});
  const installed=await state();
  assert.ok(installed.inspections&&installed.config&&installed.rpc);
  assert.equal(installed.ledger_count,2);assert.equal(installed.transactions,0);
  const [gate]=await client`select enforce_ready from public.hk_linen_policy_config`;
  assert.equal(gate.enforce_ready,false);
  const [entry]=await client`select hash,created_at from drizzle.__drizzle_migrations order by created_at desc limit 1`;
  assert.equal(entry.hash,migration.hash);assert.equal(Number(entry.created_at),migration.folderMillis);
  await migrate(db,{migrationsFolder:folder});
  assert.deepEqual(await state(),installed,'replay must not apply again');
  console.log('PASS tracked Drizzle migration: atomic rollback, exact ledger hash, initial gate OFF, idempotent rerun, no transactions');
 }finally{rmSync(scratch,{recursive:true,force:true});await client.end();}
});
