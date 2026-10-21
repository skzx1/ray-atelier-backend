import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { pgliteAdapter, type DB, one } from '../src/lib/db';
import { Store } from '../src/lib/store';
import { hashPassword, checkPassword, createSession, sessionUser, imageMime, sameOrigin, rateLimit } from '../src/lib/security';
import type { User } from '../src/lib/types';
let p:PGlite,db:DB,store:Store,seller:User,a:User,b:User;
let count=0;
const future='2099-10-10';
before(async()=>{
 p=new PGlite();await p.exec(await readFile('database/001_initial.sql','utf8'));db=pgliteAdapter(p);store=new Store(db);
 for(const [name,role,phone] of [['owner','seller','0800000000'],['a','customer','0800000001'],['b','customer','0800000002']]){const u=await one<User>(db,'INSERT INTO users(username,password_hash,full_name,phone,address,role) VALUES($1,$2,$1,$3,\'test\',$4) RETURNING *',[name==='a'?'aaa':name==='b'?'bbb':name,'hash',phone,role]);if(role==='customer')await db.query('INSERT INTO carts(user_id) VALUES($1)',[u!.user_id]);if(name==='owner')seller=u!;if(name==='a')a=u!;if(name==='b')b=u!;}
 await store.action(seller,'species_save',{name:'Test species',description:'test'});
 await store.action(seller,'settings',{shop_name:'Test store',shop_description:'test',bank_name:'test',account_name:'test',account_number:'test',contact_phone:'test',pickup_address:'test',accepting_orders:true});
});
after(async()=>{await p.close();});
async function fish(){const f=await one<{stingray_id:number}>(db,"INSERT INTO stingrays(species_id,gender,size_cm,price_satang) VALUES(1,'female',15,100000) RETURNING stingray_id");return f!.stingray_id;}
async function checkout(user=a,method='pickup'){const f=await fish();await store.action(user,'cart_add',{id:f});const o=await store.action(user,'checkout',{method,date:future,address:'Test pickup'});return {id:o.order_id as number,fish:f};}
async function image(user:User,purpose:string){const id=randomUUID();await db.query('INSERT INTO uploads(upload_id,owner_id,purpose,mime_type,file_bytes) VALUES($1,$2,$3,\'image/png\',$4)',[id,user.user_id,purpose,Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0])]);return '/api/files/'+id;}
async function paid(method='pickup'){const o=await checkout(a,method);await store.action(a,'payment_submit',{id:o.id,evidence_path:await image(a,'payment')});await store.action(seller,'verify',{id:o.id,approve:true});return o;}
async function ready(method='pickup'){const o=await paid(method);await store.action(seller,'pack',{id:o.id,complete:false});await store.action(seller,'pack',{id:o.id,complete:true});return o;}
test('passwords hashed, unique salt, wrong password rejected',async()=>{const h=await hashPassword('a-long-password');assert.ok(await checkPassword('a-long-password',h));assert.equal(await checkPassword('wrong',h),false);assert.notEqual(h,await hashPassword('a-long-password'));});
test('sessions revocable and expired sessions rejected',async()=>{const token=await createSession(db,a.user_id);assert.equal((await sessionUser(db,token))?.user_id,a.user_id);await db.query("UPDATE sessions SET expires_at=now()-interval '1 minute'");assert.equal(await sessionUser(db,token),null);});
test('cross-origin writes and missing marker rejected',()=>{assert.throws(()=>sameOrigin(new Request('https://shop.example/api',{headers:{origin:'https://other.example','X-Ray-Request':'1'}})));assert.throws(()=>sameOrigin(new Request('https://shop.example/api',{headers:{origin:'https://shop.example'}})));sameOrigin(new Request('https://shop.example/api',{headers:{origin:'https://shop.example','X-Ray-Request':'1'}}));});
test('image magic bytes reject executable and SVG',()=>{assert.throws(()=>imageMime(Buffer.from('<svg></svg>xxxx')));assert.throws(()=>imageMime(Buffer.from('MZ executable bytes')));assert.equal(imageMime(Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0])),'image/png');});
test('anonymous mutation rejected',async()=>{await assert.rejects(store.action(null,'cart_add',{id:1}));});
test('customer cannot create species or access seller settings',async()=>{await assert.rejects(store.action(a,'species_save',{name:'No',description:''}));await assert.rejects(store.action(a,'settings',{}));});
test('closed store cannot checkout; transaction leaves cart unchanged',async()=>{const f=await fish();await store.action(a,'cart_add',{id:f});await db.query("UPDATE shop_settings SET settings=jsonb_set(settings,'{accepting_orders}','false')");await assert.rejects(store.action(a,'checkout',{method:'pickup',date:future,address:'test'}));assert.ok((await store.state(a)).cart.some(x=>x.stingray_id===f));await store.action(a,'cart_remove',{id:f});await db.query("UPDATE shop_settings SET settings=jsonb_set(settings,'{accepting_orders}','true')");});
test('checkout reserves single fish and exposes snapshot items',async()=>{const o=await checkout();const s=await store.state(a);const order=s.orders.find(x=>x.order_id===o.id)!;assert.equal(order.items.length,1);assert.equal(order.items[0].price_satang,100000);assert.equal(order.items[0].stingray_id,o.fish);assert.equal(s.cart.length,0);assert.ok(!s.catalog.some(x=>x.stingray_id===o.fish));});
test('empty cart rejected',async()=>{await assert.rejects(store.action(b,'checkout',{method:'pickup',date:future,address:'test'}));});
test('two buyers cannot reserve same fish and failed checkout rolls back',async()=>{const f=await fish();await store.action(a,'cart_add',{id:f});await store.action(b,'cart_add',{id:f});await store.action(a,'checkout',{method:'pickup',date:future,address:'test'});await assert.rejects(store.action(b,'checkout',{method:'pickup',date:future,address:'test'}));assert.equal((await one<{n:number}>(db,'SELECT count(*)::int n FROM fish_reservations WHERE stingray_id=$1',[f]))!.n,1);await store.action(b,'cart_remove',{id:f});});
test('checkout unavailable item rejects entire cart',async()=>{const f1=await fish(),f2=await fish();await store.action(b,'cart_add',{id:f1});await store.action(b,'cart_add',{id:f2});await store.action(seller,'fish_unfit',{id:f2});await assert.rejects(store.action(b,'checkout',{method:'pickup',date:future,address:'test'}));assert.equal((await one<{status:string}>(db,'SELECT status FROM stingrays WHERE stingray_id=$1',[f1]))!.status,'available');await store.action(b,'cart_remove',{id:f1});await store.action(b,'cart_remove',{id:f2});});
test('self-delivery requires seller availability',async()=>{const f=await fish();await store.action(b,'cart_add',{id:f});await assert.rejects(store.action(b,'checkout',{method:'self_delivery',date:future,address:'test'}));await store.action(seller,'schedule',{date:future,available:true});const r=await store.action(b,'checkout',{method:'self_delivery',date:future,address:'test'});assert.ok(r.order_id);});
test('invalid dates rejected',async()=>{const f=await fish();await store.action(b,'cart_add',{id:f});for(const date of ['2000-01-01','2099-02-31'])await assert.rejects(store.action(b,'checkout',{method:'pickup',date,address:'test'}));await store.action(b,'cart_remove',{id:f});});
