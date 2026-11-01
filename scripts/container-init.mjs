import { spawnSync } from 'node:child_process';

// Runs against the database supplied by Compose; never loads a host .env.local.
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
for (const command of ['migrate', 'seed']) {
  const result = spawnSync(process.execPath,
    ['node_modules/tsx/dist/cli.mjs', 'scripts/database.ts', command],
    { stdio: 'inherit', env: process.env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
