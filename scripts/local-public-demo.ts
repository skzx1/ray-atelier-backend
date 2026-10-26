import {readFile} from 'node:fs/promises';
import {database,one} from '../src/lib/db';
import {seedPublicDemo} from './public-demo';
if(process.env.DATABASE_URL||process.env.LOCAL_DEMO!=='1'||process.env.VERCEL)throw new Error('Local preview only');
const db=await database();
if(!await one(db,"SELECT 1 FROM information_schema.tables WHERE table_name='users'"))await db.transaction(async tx=>{for(const sql of (await readFile('database/001_initial.sql','utf8')).split(';').map(s=>s.trim()).filter(Boolean))await tx.query(sql);});
console.log(await seedPublicDemo(db,await readFile('fixtures/demo-receipt.png')));
process.exit(0);
