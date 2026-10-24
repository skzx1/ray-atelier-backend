import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter,one,type DB} from '../src/lib/db';
import {seedPublicDemo} from '../scripts/public-demo';
import {Store} from '../src/lib/store';
import {demoAccounts} from '../src/lib/demo';
import {checkPassword} from '../src/lib/security';
import type {User} from '../src/lib/types';
let p:PGlite,db:DB,store:Store,seller:User,customer:User;
before(async()=>{p=new PGlite();await p.exec(await readFile('database/001_initial.sql','utf8'));db=pgliteAdapter(p);store=new Store(db);await seedPublicDemo(db,await readFile('fixtures/demo-receipt.png'));seller=(await one<User>(db,"SELECT * FROM users WHERE username='seller_demo'"))!;customer=(await one<User>(db,"SELECT * FROM users WHERE username='customer_demo'"))!;});
after(async()=>{await p.close();});
test('public demo has twelve available fish and separate seller/customer credentials',async()=>{
 const state=await store.state(customer);assert.equal(state.settings.demo_mode,true);assert.equal(state.catalog.length,12);assert.equal(state.orders.length,3);assert.equal(new Set(state.catalog.map(f=>f.species_name)).size,3);
 assert.equal(seller.role,'seller');assert.equal(customer.role,'customer');
 for(const account of Object.values(demoAccounts)){const u=await one<{password_hash:string}>(db,'SELECT password_hash FROM users WHERE username=$1',[account.username]);assert.ok(await checkPassword(account.password,u!.password_hash));assert.notEqual(u!.password_hash,account.password);}
 assert.equal(state.settings.account_number,'DEMO-NO-TRANSFER');
});
test('seed is repeatable without resetting users, fish, or orders',async()=>{assert.deepEqual(await seedPublicDemo(db,await readFile('fixtures/demo-receipt.png')),{created:false});assert.equal((await store.state(customer)).catalog.length,12);});
test('demo accounts cannot change shared passwords, profile or real bank details',async()=>{
 for(const action of ['password','profile','settings'])await assert.rejects(()=>store.action(seller,action,{}),/ถูกล็อก/);
 await assert.rejects(()=>store.action(customer,'password',{}),/ถูกล็อก/);
 const owner={...seller,user_id:999,username:'owner'};await assert.rejects(()=>store.action(owner,'settings',{}),/รับเงินจริง/);
 assert.equal((await store.settings()).demo_mode,true);
});
