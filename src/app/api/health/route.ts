import { database } from '@/lib/db';
export async function GET(){try{await (await database()).query('SELECT 1 FROM schema_migrations LIMIT 1');return Response.json({status:'ok'},{headers:{'Cache-Control':'no-store'}});}catch{return Response.json({status:'unavailable'},{status:503});}}
