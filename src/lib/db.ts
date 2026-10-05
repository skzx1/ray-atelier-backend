import { Pool, type PoolClient } from 'pg';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
export type QueryResult<T=Record<string,unknown>> = {rows:T[];rowCount:number|null};
export interface DB { query<T=Record<string,unknown>>(sql:string,args?:unknown[]):Promise<QueryResult<T>>; transaction<T>(fn:(tx:DB)=>Promise<T>):Promise<T> }
class PgConnection implements DB {
  constructor(private connection:Pool|PoolClient) {}
  async query<T=Record<string,unknown>>(sql:string,args:unknown[]=[]):Promise<QueryResult<T>> {const r=await this.connection.query(sql,args);return {rows:r.rows as T[],rowCount:r.rowCount};}
  async transaction<T>(fn:(tx:DB)=>Promise<T>):Promise<T> {
    if(!(this.connection instanceof Pool)) throw new Error('Nested transaction is not supported');
    const client=await this.connection.connect();
    try {await client.query('BEGIN');await client.query("SET LOCAL lock_timeout='8s'");const result=await fn(new PgConnection(client));await client.query('COMMIT');return result;}
    catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  }
}
export function pgDatabase(pool:Pool):DB{return new PgConnection(pool);}
let instance:Promise<DB>|undefined;
export async function database():Promise<DB> {
  if(!instance) instance=(async()=>{
    if(process.env.DATABASE_URL) {
      const url=new URL(process.env.DATABASE_URL);
      if(!['postgres:','postgresql:'].includes(url.protocol)) throw new Error('DATABASE_URL must be PostgreSQL');
      if(url.hostname.endsWith('.neon.tech'))url.searchParams.set('sslmode','verify-full');
      const pool=new Pool({connectionString:url.toString(),max:5,idleTimeoutMillis:10000,connectionTimeoutMillis:10000});
      pool.on('error',()=>console.error('Database connection interrupted'));
      return new PgConnection(pool);
    }
    if(process.env.LOCAL_DEMO==='1' && process.env.NODE_ENV!=='production' && !process.env.VERCEL) {
      const {PGlite}=await import('@electric-sql/pglite');
      const dataPath=process.env.LOCAL_DEMO_PATH||'.local-data/demo-db';
      await mkdir(dirname(dataPath),{recursive:true});
      const p=new PGlite(dataPath);
      return pgliteAdapter(p);
    }
    throw new Error('DATABASE_NOT_CONFIGURED');
  })();
  return instance;
}
export function pgliteAdapter(p:{query:(sql:string,args?:unknown[])=>Promise<unknown>;transaction:<T>(fn:(tx:unknown)=>Promise<T>)=>Promise<T>}):DB {
  return {async query<T>(sql:string,args:unknown[]=[]) {const r=await p.query(sql,args) as {rows:T[];affectedRows:number};return {rows:r.rows,rowCount:r.affectedRows??r.rows.length};},
    async transaction<T>(fn:(tx:DB)=>Promise<T>){return p.transaction(tx=>fn(pgliteAdapter(tx as typeof p)));}};
}
export async function one<T>(db:DB,sql:string,args:unknown[]=[]):Promise<T|undefined>{return (await db.query<T>(sql,args)).rows[0];}
