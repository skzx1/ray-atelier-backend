import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter,type DB} from '../src/lib/db';
import {OrderQueries,csvCell} from '../src/lib/orders';
import {Store} from '../src/lib/store';
import type {User} from '../src/lib/types';
let p:PGlite,db:DB,queries:OrderQueries,seller:User,a:User,b:User;
before(async()=>{
 p=new PGlite();await p.exec(await readFile('database/001_initial.sql','utf8'));db=pgliteAdapter(p);queries=new OrderQueries(db);
 const users=(await db.query<User>("INSERT INTO users(username,password_hash,full_name,phone,address,role) VALUES('owner','hash','Seller','0800000000','Test','seller'),('customer-a','hash','Old history buyer','0800000001','Test','customer'),('customer-b','hash','Private buyer','0800000002','Test','customer') RETURNING *")).rows;
 [seller,a,b]=users;await db.query('INSERT INTO carts(user_id) VALUES($1),($2)',[a.user_id,b.user_id]);
 await db.query("INSERT INTO orders(customer_id,total_satang,shipping_address,requested_date,receiving_method,order_status,reservation_expiry) SELECT $1,10000,'Test','2099-10-10','pickup',CASE WHEN n=1 THEN 'pending_payment' WHEN n=2 THEN 'cancelled' WHEN n=3 THEN 'ready' ELSE 'completed' END,now()+interval '1 day' FROM generate_series(1,130) n",[a.user_id]);
 await db.query("INSERT INTO orders(customer_id,total_satang,shipping_address,requested_date,receiving_method,order_status,reservation_expiry) VALUES($1,99000,'Private','2099-10-10','bus','completed',now()+interval '1 day')",[b.user_id]);
 await db.query("INSERT INTO species(species_name) VALUES('Historical fish')");await db.query("INSERT INTO stingrays(species_id,gender,size_cm,price_satang,status) VALUES(1,'female',15,20000,'sold')");await db.query('INSERT INTO order_items(order_id,stingray_id,price_satang) VALUES(1,1,10000)');
 await db.query("INSERT INTO payments(order_id,amount_satang,evidence_path,payment_status) VALUES(1,10000,'proof','pending'),(2,10000,'proof','verified')");
 await db.query("INSERT INTO refunds(payment_id,amount_satang,refund_status) SELECT payment_id,10000,'pending' FROM payments WHERE order_id=2");
});
after(async()=>{await p.close();});
test('pagination traverses all 131 records without overlap and clamps obsolete pages',async()=>{
 const first=await queries.list(seller),second=await queries.list(seller,{page:2}),last=await queries.list(seller,{page:999});
 assert.equal(first.total,131);assert.equal(first.pages,7);assert.equal(first.orders.length,20);assert.equal(second.orders.length,20);assert.equal(last.orders.length,11);assert.equal(last.page,7);
 assert.ok(first.orders.every(o=>!second.orders.some(n=>n.order_id===o.order_id)));assert.equal(last.orders.at(-1)!.order_id,1);
});
test('pending payment and refund older than 100 records remain accessible',async()=>{
 assert.equal((await queries.list(seller,{scope:'payments'})).orders[0].order_id,1);
 const refunds=await queries.list(seller,{scope:'refunds',status:'pending'});assert.equal(refunds.total,1);assert.equal(refunds.orders[0].order_id,2);
 assert.equal((await queries.list(seller,{scope:'refunds',status:'completed'})).total,0);
});
test('search matches exact order codes, buyer names and phone; wildcards remain literal',async()=>{
 assert.equal((await queries.list(seller,{q:'RAY-00001'})).orders[0].order_id,1);
 assert.equal((await queries.list(seller,{q:'Old history'})).total,130);
 assert.equal((await queries.list(seller,{q:'0800000002'})).total,1);
 assert.equal((await queries.list(seller,{q:"%' OR 1=1 --"})).total,0);
 assert.equal((await queries.list(seller,{q:'%'})).total,0);
 assert.equal((await queries.list(seller,{status:'ready'})).orders[0].order_id,3);
});
