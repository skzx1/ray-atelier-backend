import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter,one} from '../src/lib/db';
import {Store} from '../src/lib/store';
import {OrderQueries} from '../src/lib/orders';
import {createSession,sessionUser} from '../src/lib/security';
import {activateProduction} from '../scripts/archive-store';
import type {User} from '../src/lib/types';
test('production archive retains history, revokes public accounts, excludes old stock and totals, preserves real orders',async()=>{
 const p=new PGlite();try{
 await p.exec(await readFile('database/001_initial.sql','utf8'));const db=pgliteAdapter(p),store=new Store(db),queries=new OrderQueries(db);
 const users=(await db.query<User>("INSERT INTO users(username,password_hash,full_name,phone,address,role) VALUES('owner','hash','Owner','0800000000','Shop','seller'),('customer_demo','hash','Old customer','0800000001','Old','customer'),('seller_demo','hash','Old seller','0800000002','Old','seller'),('real-customer','hash','Buyer','0800000003','Address','customer') RETURNING *")).rows;
 const [owner,oldCustomer,oldSeller,real]=users;
 await db.query("INSERT INTO species(species_name) VALUES('Motoro'),('UI TEST')");
 await db.query("INSERT INTO stingrays(species_id,gender,size_cm,price_satang) VALUES(2,'female',20,10000),(1,'male',25,20000)");
 await db.query("INSERT INTO orders(customer_id,total_satang,shipping_address,requested_date,receiving_method,order_status,reservation_expiry) VALUES($1,10000,'Old','2099-01-01','pickup','paid',now()),($2,20000,'Real','2099-01-02','pickup','paid',now())",[oldCustomer.user_id,real.user_id]);
 await db.query('INSERT INTO order_items(order_id,stingray_id,price_satang) VALUES(1,1,10000),(2,2,20000)');
 await db.query("INSERT INTO payments(order_id,amount_satang,evidence_path,payment_status) VALUES(1,10000,'/old','verified'),(2,20000,'/real','verified')");
 const oldToken=await createSession(db,oldCustomer.user_id),ownerToken=await createSession(db,owner.user_id),publicSeller=await createSession(db,oldSeller.user_id);
 const settings={shop_name:'Shop',shop_description:'Real shop',bank_name:'Bank',account_name:'Owner',account_number:'1234567890',contact_phone:'0800000000',pickup_address:'Shop address',accepting_orders:true};
 const plan={usernames:['customer_demo','seller_demo'],fish_ids:[1],species_ids:[2],schedule_dates:[]};
 await activateProduction(db,plan,settings);
 assert.equal(await sessionUser(db,oldToken),null);assert.equal(await sessionUser(db,publicSeller),null);assert.equal((await sessionUser(db,ownerToken))?.user_id,owner.user_id);
 const state=await store.state(owner);assert.deepEqual(state.catalog.map(f=>f.stingray_id),[2]);assert.deepEqual(state.orders.map(o=>o.order_id),[2]);assert.equal(state.report?.received_satang,20000);assert.equal(state.report?.order_count,1);assert.equal(state.species.length,1);
 assert.equal((await queries.list(owner)).total,1);assert.equal((await queries.csv(owner)).includes('Old customer'),false);await assert.rejects(()=>queries.detail(owner,1),/ไม่พบ/);await assert.rejects(()=>store.lockOrder(db,owner,1),/ไม่พบ/);
 await assert.rejects(()=>store.action(owner,'fish_unfit',{id:1}),/ไม่พบ/);
 assert.equal((await one<{n:number}>(db,'SELECT count(*)::int n FROM orders'))?.n,2);assert.equal((await one<{n:number}>(db,'SELECT count(*)::int n FROM stingrays'))?.n,2);
 await db.query("UPDATE shop_settings SET settings=jsonb_set(settings,'{shop_name}','\"Updated\"')");assert.deepEqual(await activateProduction(db,plan,settings),{already_applied:true});assert.equal((await store.settings()).shop_name,'Updated');
 }finally{await p.close()}
});
