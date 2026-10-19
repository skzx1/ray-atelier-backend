import { spawn, spawnSync } from 'node:child_process';
const env = { ...process.env, DATABASE_URL: '', LOCAL_DEMO: '1', APP_URL: process.env.APP_URL || 'http://127.0.0.1:3000' };
const setup = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/database.ts', 'demo'], { env, stdio: 'inherit' });
if (setup.status !== 0) process.exit(setup.status || 1);
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--hostname', '127.0.0.1', '--port', '4000'], { env, stdio: 'inherit' });
child.on('exit', code => process.exit(code || 0));
