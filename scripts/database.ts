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
