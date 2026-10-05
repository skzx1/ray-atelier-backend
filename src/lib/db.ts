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
