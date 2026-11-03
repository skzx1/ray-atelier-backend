import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter,one} from '../src/lib/db';
import {createSession,refreshSession,sessionUser,digest,sessionMaxAge,sessionCookieOptions} from '../src/lib/security';

test('sessions persist for 30 days, renew active logins and preserve other devices without reviving revoked or expired tokens',async()=>{
 const p=new PGlite();try{
  await p.exec(await readFile('database/001_initial.sql','utf8'));const db=pgliteAdapter(p);
  const u=await one<{user_id:number}>(db,"INSERT INTO users(username,password_hash,full_name,phone,address,role) VALUES('owner','hash','Owner','0800000000','','seller') RETURNING user_id");
  const first=await createSession(db,u!.user_id),second=await createSession(db,u!.user_id);
  assert.equal(sessionMaxAge,2592000);assert.equal((await sessionUser(db,first))?.user_id,u!.user_id);assert.equal((await sessionUser(db,second))?.user_id,u!.user_id);
  assert.equal(await refreshSession(db,first),false);
  await db.query("UPDATE sessions SET expires_at=now()+interval '1 day' WHERE token_hash=$1",[digest(first)]);
  assert.equal(await refreshSession(db,first),true);
  const remaining=await one<{seconds:number}>(db,'SELECT extract(epoch FROM expires_at-now())::float8 seconds FROM sessions WHERE token_hash=$1',[digest(first)]);
  assert.ok(remaining!.seconds>2591900&&remaining!.seconds<=2592000);
  await db.query('DELETE FROM sessions WHERE token_hash=$1',[digest(first)]);assert.equal(await refreshSession(db,first),false);assert.equal(await sessionUser(db,first),null);
  assert.equal((await sessionUser(db,second))?.user_id,u!.user_id);
  await db.query("UPDATE sessions SET expires_at=now()-interval '1 second' WHERE token_hash=$1",[digest(second)]);assert.equal(await refreshSession(db,second),false);assert.equal(await sessionUser(db,second),null);
  const third=await createSession(db,u!.user_id);await db.query('UPDATE users SET archived_at=now() WHERE user_id=$1',[u!.user_id]);assert.equal(await refreshSession(db,third),false);assert.equal(await sessionUser(db,third),null);
  const options=sessionCookieOptions();assert.equal(options.httpOnly,true);assert.equal(options.sameSite,'lax');assert.equal(options.path,'/');assert.equal(options.maxAge,2592000);
 }finally{await p.close();}
});
