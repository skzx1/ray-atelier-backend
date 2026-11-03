import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {database} from '../src/lib/db';
import {activateProduction} from './archive-store';
try{process.loadEnvFile('.env.local');}catch{}
const db=await database();
const plan=JSON.parse(await readFile(process.argv[2],'utf8'));
const before=await db.query('SELECT settings FROM shop_settings WHERE id=1');
if(!process.argv.includes('--apply')){console.log(JSON.stringify({mode:'review',plan,previous_settings:before.rows}));process.exit(0);}
await mkdir('.local-data',{recursive:true});await writeFile('.local-data/production-settings-before.json',JSON.stringify(before.rows));
await db.query(await readFile('database/002_archive_support.sql','utf8'));
console.log(JSON.stringify(await activateProduction(db,plan.archive,plan.settings)));process.exit(0);
