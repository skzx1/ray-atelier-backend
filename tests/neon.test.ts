import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {Pool} from 'pg';
import {pgDatabase,one} from '../src/lib/db';
import {Store} from '../src/lib/store';
import type {User} from '../src/lib/types';
try{process.loadEnvFile('.env.local');}catch{}
test('PostgreSQL: two independent connections race checkout; exactly one wins',{skip:process.env.TEST_NEON!=='1'&&process.env.TEST_POSTGRES!=='1'},async()=>{
 if(!process.env.DATABASE_URL)throw new Error('No PostgreSQL test connection configured');
 const schema='test_ray_'+randomBytes(6).toString('hex');
 const url=new URL(process.env.DATABASE_URL);
 if(url.hostname.endsWith('.neon.tech')) {
  url.searchParams.set('sslmode','verify-full');
  url.hostname=url.hostname.replace('-pooler.','.'); // Neon needs a direct session connection for the isolated schema.
 }
 const admin=new Pool({connectionString:url.toString(),max:1});
 let pool:Pool|undefined;
 try{
  await admin.query(`CREATE SCHEMA "${schema}"`);
  pool=new Pool({connectionString:url.toString(),options:`-c search_path=${schema}`,max:5});
  const db=pgDatabase(pool);await db.query(await readFile('database/001_initial.sql','utf8'));
  const store=new Store(db);
  const users:User[]=[];
  for(let i=0;i<2;i++){const u=await one<User>(db,"INSERT INTO users(username,password_hash,full_name,phone,address,role) VALUES($1,'test',$1,$2,'test','customer') RETURNING *",['buyer'+i,'080000000'+i]);users.push(u!);await db.query('INSERT INTO carts(user_id) VALUES($1)',[u!.user_id]);}
  await db.query("INSERT INTO species(species_name) VALUES('Test')");await db.query("INSERT INTO stingrays(species_id,gender,size_cm,price_satang) VALUES(1,'female',15,100000)");await db.query("UPDATE shop_settings SET settings=jsonb_set(settings,'{accepting_orders}','true')");
  for(const u of users)await store.action(u,'cart_add',{id:1});
  const result=await Promise.allSettled(users.map(u=>store.action(u,'checkout',{method:'pickup',date:'2099-10-10',address:'Test'})));
  assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(result.filter(r=>r.status==='rejected').length,1);
  assert.equal((await one<{count:number}>(db,'SELECT count(*)::int count FROM orders'))!.count,1);
  assert.equal((await one<{count:number}>(db,'SELECT count(*)::int count FROM fish_reservations'))!.count,1);
  const winner=users[result[0].status==='fulfilled'?0:1];const order=(await store.state(winner)).orders[0];assert.equal(order.items.length,1);assert.equal(order.items[0].price_satang,100000);
 }finally{
  if(pool)await pool.end();
  if(!/^test_ray_[0-9a-f]{12}$/.test(schema))throw new Error('Unexpected cleanup target');
  await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);await admin.end();
 }
});
