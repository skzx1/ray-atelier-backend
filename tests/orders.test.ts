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
test('customer ownership is applied before pagination and search',async()=>{
 const page=await queries.list(a,{page:7});assert.equal(page.total,130);assert.ok(page.orders.every(o=>o.customer_id===a.user_id));
 assert.equal((await queries.list(a,{q:'Private buyer'})).total,0);assert.equal((await queries.list(b)).total,1);
 await assert.rejects(queries.list(null));await assert.rejects(queries.list(a,{scope:'payments'}));await assert.rejects(queries.list(a,{scope:'refunds'}));
});
test('old-order detail preserves the purchase price and denies other buyers',async()=>{
 const order=await queries.detail(a,1);assert.equal(order.items.length,1);assert.equal(order.items[0].price_satang,10000);assert.equal(order.payment!.payment_status,'pending');
 await assert.rejects(queries.detail(b,1),{status:404});await assert.rejects(queries.detail(null,1));
});
test('work queue counts include old pending records beyond dashboard preview',async()=>{
 const state=await new Store(db).state(seller);assert.equal(state.orders.length,20);assert.ok(!state.orders.some(o=>o.order_id===1));assert.deepEqual(state.work_queue,{pending_payments:1,packing_orders:1,pending_refunds:1});
 assert.equal((await new Store(db).state(a)).work_queue,null);
});
test('CSV includes every matching order, applies filters and requires seller access',async()=>{
 const csv=await queries.csv(seller);assert.equal(csv.split('\r\n').filter(Boolean).length,132);assert.ok(csv.includes('RAY-00001'));assert.ok(csv.includes('RAY-00131'));
 const filtered=await queries.csv(seller,{scope:'refunds',status:'pending'});assert.equal(filtered.split('\r\n').filter(Boolean).length,2);assert.ok(filtered.includes('RAY-00002'));
 await assert.rejects(queries.csv(a));await assert.rejects(queries.csv(null));
});
test('CSV escapes quoted values and spreadsheet formula prefixes',()=>{
 assert.equal(csvCell('A "quote"'), '"A ""quote"""');assert.equal(csvCell('  =SUM(A1)'), '"\'  =SUM(A1)"');assert.equal(csvCell('@formula'),'"\'@formula"');assert.equal(csvCell('ordinary'),'"ordinary"');
});
test('print report includes all matching rows and exact totals, omits private fields and denies non-sellers',async()=>{
 const all=await queries.report(seller);assert.equal(all.count,131);assert.equal(all.rows.length,131);assert.equal(all.total_satang,1399000);assert.equal(all.rows.at(-1)!.order_id,1);
 assert.ok(all.rows.every(o=>!('phone' in o)&&!('shipping_address' in o)));
 const filtered=await queries.report(seller,{status:'ready'});assert.equal(filtered.count,1);assert.equal(filtered.rows[0].order_id,3);assert.equal(filtered.total_satang,10000);
 const none=await queries.report(seller,{q:'does-not-exist'});assert.equal(none.count,0);assert.equal(none.total_satang,0);
 await assert.rejects(queries.report(a),{status:403});await assert.rejects(queries.report(null));
 const archived=await db.query<{order_id:number}>('UPDATE orders SET archived_at=now() WHERE order_id=131 RETURNING order_id');
 try{const active=await queries.report(seller);assert.equal(active.count,130);assert.equal(active.total_satang,1300000);}finally{await db.query('UPDATE orders SET archived_at=null WHERE order_id=$1',[archived.rows[0].order_id]);}
});
test('invalid page/filter/search input rejected instead of widening access',async()=>{
 for(const input of [{page:0},{page:-1},{page:1.5},{page:'not-a-number'},{page:1000001},{scope:'unknown'},{status:'unknown'},{scope:'all',status:'pending'},{scope:'refunds',status:'shipping'},{q:'x'.repeat(81)}])await assert.rejects(queries.list(seller,input));
});
