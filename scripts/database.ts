import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { database, one } from '../src/lib/db';
import { hashPassword } from '../src/lib/security';
import { Store } from '../src/lib/store';
try{process.loadEnvFile('.env.local');}catch{}
const command=process.argv[2];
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
 const access='seller-access.txt';
 await mkdir('.local-data',{recursive:true});await writeFile('.local-data/'+access,`Seller login\nUsername: ${username}\nPassword: ${password}\nStore at: configured deployment URL\nKeep this file private. Do not commit.\n`);console.log('Seller created. Private credentials saved in .local-data/'+access);
}
if(command==='migrate'){await migrate();await db.query(await readFile('database/002_archive_support.sql','utf8'));}
if(command==='seed')await seed();
if(command==='seller')await seller();
if(!['migrate','seed','seller'].includes(command))throw new Error('Use migrate, seed, or seller');
process.exit(0);
