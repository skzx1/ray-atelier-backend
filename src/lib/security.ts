import { randomBytes, createHash, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { z } from 'zod';
import { one, type DB } from './db';
import type { User } from './types';
const scrypt=promisify(scryptCallback);
export class AppError extends Error {constructor(message:string,public status=400){super(message);}}
export async function hashPassword(password:string){const salt=randomBytes(16).toString('hex');const hash=await scrypt(password,salt,64) as Buffer;return `${salt}:${hash.toString('hex')}`;}
export async function checkPassword(password:string,stored:string){const [salt,hex]=stored.split(':');if(!salt||!hex)return false;const hash=await scrypt(password,salt,64) as Buffer;const compare=Buffer.from(hex,'hex');return hash.length===compare.length&&timingSafeEqual(hash,compare);}
export const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
export function sessionCookieSecure(appUrl=process.env.APP_URL,nodeEnv=process.env.NODE_ENV) {
  if(nodeEnv!=='production')return false;
  // A production build can run over plain HTTP on an explicitly configured local Docker origin.
  // All remote origins (including misconfigured HTTP origins) retain Secure cookies.
  try {
    const origin=new URL(appUrl||'');
    if(origin.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(origin.hostname))return false;
  } catch {}
  return true;
}
export const sessionMaxAge=60*60*24*30;
export function sessionCookieOptions(){return {httpOnly:true,secure:sessionCookieSecure(),sameSite:'lax' as const,path:'/',maxAge:sessionMaxAge};}
export async function createSession(db:DB,userId:number){const token=randomBytes(32).toString('base64url');await db.query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+$3::integer*interval '1 second')",[digest(token),userId,sessionMaxAge]);return token;}
export async function refreshSession(db:DB,token:string){
 if(!token||token.length>100)return false;
 const result=await db.query("UPDATE sessions s SET expires_at=now()+$2::integer*interval '1 second' FROM users u WHERE s.token_hash=$1 AND s.user_id=u.user_id AND s.expires_at>now() AND s.expires_at<now()+interval '29 days' AND u.archived_at IS NULL AND u.username NOT IN ('seller_demo','customer_demo','demo') RETURNING s.token_hash",[digest(token),sessionMaxAge]);
 return !!result.rowCount;
}
export async function sessionUser(db:DB,token:string|undefined):Promise<User|null>{if(!token||token.length>100)return null;return await one<User>(db,"SELECT u.user_id,u.username,u.full_name,u.phone,u.address,u.role FROM sessions s JOIN users u USING(user_id) WHERE token_hash=$1 AND expires_at>now() AND u.archived_at IS NULL AND u.username NOT IN ('seller_demo','customer_demo','demo')",[digest(token)])??null;}
export function requireUser(user:User|null):User {if(!user)throw new AppError('กรุณาเข้าสู่ระบบ',401);return user;}
export function requireRole(user:User|null,role:'customer'|'seller'):User {const u=requireUser(user);if(u.role!==role)throw new AppError('คุณไม่มีสิทธิ์ทำรายการนี้',403);return u;}
export async function rateLimit(db:DB,bucket:string,limit=12) {
  const r=await one<{count:number}>(db,"INSERT INTO auth_attempts(bucket,count,window_start) VALUES($1,1,now()) ON CONFLICT(bucket) DO UPDATE SET count=CASE WHEN auth_attempts.window_start<now()-interval '15 minutes' THEN 1 ELSE auth_attempts.count+1 END,window_start=CASE WHEN auth_attempts.window_start<now()-interval '15 minutes' THEN now() ELSE auth_attempts.window_start END RETURNING count",[digest(bucket)]);
  if(r!.count>limit)throw new AppError('ทำรายการถี่เกินไป กรุณาลองใหม่ใน 15 นาที',429);
}
export function sameOrigin(request:Request) {
  const origin=request.headers.get('origin');
  const expected=process.env.APP_URL||new URL(request.url).origin;
  if(!origin||new URL(origin).origin!==new URL(expected).origin||request.headers.get('x-ray-request')!=='1')throw new AppError('คำขอไม่ถูกต้อง กรุณารีเฟรชหน้า',403);
}
export const id=z.number().int().positive();
export const text=z.string().trim().min(1).max(500);
export const registration=z.object({username:z.string().trim().toLowerCase().regex(/^[a-z0-9_.-]{3,40}$/),password:z.string().min(10).max(128),full_name:text.max(100),phone:z.string().regex(/^0[0-9]{8,9}$/)});
export function imageMime(bytes:Buffer){if(bytes.length<12)throw new AppError('ไฟล์รูปภาพไม่ถูกต้อง');if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';if(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP')return 'image/webp';throw new AppError('รองรับเฉพาะรูป JPG, PNG และ WebP');}
