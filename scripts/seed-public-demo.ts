import {readFile} from 'node:fs/promises';
import {database} from '../src/lib/db';
import {seedPublicDemo} from './public-demo';
try{process.loadEnvFile('.env.local');}catch{}
if(!process.env.DATABASE_URL)throw new Error('Configure the Neon store before preparing public demo');
console.log(await seedPublicDemo(await database(),await readFile('fixtures/demo-receipt.png')));
process.exit(0);
