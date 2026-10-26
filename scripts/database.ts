import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { database, one } from '../src/lib/db';
import { hashPassword } from '../src/lib/security';
import { Store } from '../src/lib/store';
try{process.loadEnvFile('.env.local');}catch{}
const command=process.argv[2];
if(command==='demo'){if(process.env.VERCEL||process.env.NODE_ENV==='production'||process.env.DATABASE_URL)throw new Error('Demo is local-only and requires no DATABASE_URL');process.env.LOCAL_DEMO='1';}
const db=await database();
async function migrate(){
 await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())');
 if(!await one(db,"SELECT version FROM schema_migrations WHERE version='001'")){
  const sql=await readFile('database/001_initial.sql','utf8');
  await db.transaction(async tx=>{for(const statement of sql.split(';').map(x=>x.trim()).filter(Boolean))await tx.query(statement);await tx.query("INSERT INTO schema_migrations(version) VALUES('001')");});console.log('Migration 001 applied');
 }else console.log('Database schema is up to date');
}
async function seed(){for(const [name,description] of [['Black Diamond','ปลากระเบนลายจุดสำหรับการเลี้ยงในระบบน้ำจืด'],['Pearl','ลวดลายสีอ่อนและรูปแบบจุดเฉพาะตัว'],['Motoro','ลายจุดวงกลมบนพื้นสีน้ำตาล']])await db.query('INSERT INTO species(species_name,description) VALUES($1,$2) ON CONFLICT(species_name) DO NOTHING',[name,description]);console.log('Species reference data prepared; no real fish or customer accounts created');}
async function seller(){
 const username=process.env.SELLER_USERNAME||'owner';if(await one(db,'SELECT user_id FROM users WHERE username=$1',[username])){console.log('Seller already exists; no password changed');return;}
 const password=process.env.SELLER_PASSWORD||randomBytes(24).toString('base64url');
 await db.query("INSERT INTO users(username,password_hash,full_name,phone,address,role) VALUES($1,$2,$3,$4,$5,'seller')",[username,await hashPassword(password),process.env.SELLER_NAME||'เจ้าของร้าน',process.env.SELLER_PHONE||'setup-'+randomBytes(8).toString('hex'),process.env.SELLER_ADDRESS||'กรุณาตั้งค่าข้อมูลบัญชีและที่อยู่ร้าน']);
 const access=process.env.LOCAL_DEMO==='1'&&!process.env.DATABASE_URL?'demo-seller-access.txt':'seller-access.txt';
 await mkdir('.local-data',{recursive:true});await writeFile('.local-data/'+access,`Seller login\nUsername: ${username}\nPassword: ${password}\nStore at: configured deployment URL\nKeep this file private. Do not commit.\n`);console.log('Seller created. Private credentials saved in .local-data/'+access);
}
if(['migrate','demo'].includes(command))await migrate();
if(['seed','demo'].includes(command))await seed();
if(['seller','demo'].includes(command))await seller();
if(command==='demo'){
 const u=await one<{user_id:number}>(db,"SELECT user_id FROM users WHERE username='demo'");
 if(!u){const c=await one<{user_id:number}>(db,"INSERT INTO users(username,password_hash,full_name,phone,address,role) VALUES('demo',$1,'ลูกค้าทดลอง','0800000001','ที่อยู่ทดสอบ','customer') RETURNING user_id",[await hashPassword('RayDemo2026!')]);await db.query('INSERT INTO carts(user_id) VALUES($1)',[c!.user_id]);}
 const s=(await db.query<{species_id:number}>('SELECT species_id FROM species ORDER BY species_id')).rows;
 if(!await one(db,'SELECT stingray_id FROM stingrays LIMIT 1'))for(let i=0;i<8;i++)await db.query('INSERT INTO stingrays(species_id,gender,size_cm,price_satang,description) VALUES($1,$2,$3,$4,$5)',[s[i%3].species_id,i%2?'male':'female',14+i,900000+i*250000,'ข้อมูลปลาทดลองสำหรับตรวจระบบ ยังไม่มีภาพปลาจริง']);
 await db.query('UPDATE shop_settings SET settings=settings||$1::jsonb WHERE id=1',[JSON.stringify({bank_name:'บัญชีทดสอบ · ห้ามโอน',account_name:'ข้อมูลทดลอง',account_number:'DEMO-NO-TRANSFER',contact_phone:'0800000000',pickup_address:'จุดรับทดสอบ',accepting_orders:true})]);
 console.log('Local demo ready. Customer: demo / RayDemo2026!; seller credentials in private file.');
}
if(!['migrate','seed','seller','demo'].includes(command))throw new Error('Use migrate, seed, seller, or demo');
process.exit(0);
