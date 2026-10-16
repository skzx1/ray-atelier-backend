import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { database, one } from '@/lib/db';
import { Store } from '@/lib/store';
import {isDemoAccount} from '@/lib/demo';
import { AppError, sameOrigin, sessionUser, registration, hashPassword, checkPassword, createSession, digest, rateLimit } from '@/lib/security';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const cookieName='ray_session';
const respond=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
function failure(error:unknown){
 if(error instanceof AppError)return respond({error:error.message},error.status);
 if(error instanceof z.ZodError)return respond({error:'ข้อมูลไม่ครบหรือไม่ถูกต้อง กรุณาตรวจช่องที่กรอก'},400);
 if((error as {code?:string})?.code==='23505')return respond({error:'ชื่อผู้ใช้ เบอร์โทร หรือชื่อรายการนี้มีอยู่แล้ว'},409);
 if((error as {code?:string})?.code==='23503')return respond({error:'รายการที่อ้างอิงไม่พบ กรุณารีเฟรช'},400);
 if(error instanceof Error&&error.message==='DATABASE_NOT_CONFIGURED')return respond({error:'ยังไม่ได้เชื่อมฐานข้อมูลร้านค้า',setup_required:true},503);
 console.error('Store request failed',{name:(error as Error)?.name,code:(error as {code?:string})?.code});
 return respond({error:'ทำรายการไม่สำเร็จ กรุณาลองใหม่'},500);
}
export async function GET(request:NextRequest){try{const db=await database();const store=new Store(db);await store.expire();const user=await sessionUser(db,request.cookies.get(cookieName)?.value);return respond(await store.state(user));}catch(error){return failure(error);}}
export async function POST(request:NextRequest){try{
 sameOrigin(request);if(Number(request.headers.get('content-length')||0)>16000)throw new AppError('คำขอมีขนาดใหญ่เกินไป',413);
 const raw=await request.text();if(raw.length>16000)throw new AppError('คำขอมีขนาดใหญ่เกินไป',413);
 let input:unknown;try{input=JSON.parse(raw);}catch{throw new AppError('ข้อมูลคำขอไม่ถูกต้อง');}
 const b=z.object({action:z.string().max(40),data:z.record(z.string(),z.unknown()).default({})}).parse(input);
 const db=await database();const store=new Store(db);const token=request.cookies.get(cookieName)?.value;const user=await sessionUser(db,token);
 const ip=request.headers.get('x-vercel-forwarded-for')||request.headers.get('x-forwarded-for')||'local';
 if(b.action==='register'||b.action==='login'){
  await rateLimit(db,'auth:'+ip,30);
  let userId:number;
  if(b.action==='register'){
   const d=registration.parse(b.data);const hashed=await hashPassword(d.password);
   userId=await db.transaction(async tx=>{const u=await one<{user_id:number}>(tx,"INSERT INTO users(username,password_hash,full_name,phone,address,role) VALUES($1,$2,$3,$4,$5,'customer') RETURNING user_id",[d.username,hashed,d.full_name,d.phone,'']);await tx.query('INSERT INTO carts(user_id) VALUES($1)',[u!.user_id]);return u!.user_id;});
  }else{
   const d=z.object({username:z.string().trim().toLowerCase().min(1).max(40),password:z.string().min(1).max(128)}).parse(b.data);
   await rateLimit(db,'username:'+d.username,15);
   if(isDemoAccount(d.username)&&!(await store.settings()).demo_mode)throw new AppError('บัญชีทดลองใช้งานได้เฉพาะร้านสาธิต',403);
   const u=await one<{user_id:number;password_hash:string}>(db,'SELECT user_id,password_hash FROM users WHERE username=$1',[d.username]);
   // Equal work even when the account does not exist.
   const valid=await checkPassword(d.password,u?.password_hash||'00000000000000000000000000000000:'+ '00'.repeat(64));
   if(!u||!valid)throw new AppError('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง',401);userId=u.user_id;
  }
  if(token)await db.query('DELETE FROM sessions WHERE token_hash=$1',[digest(token)]);
  const newToken=await createSession(db,userId);const res=respond({ok:true});res.cookies.set(cookieName,newToken,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:604800});return res;
 }
 if(b.action==='logout'){if(token)await db.query('DELETE FROM sessions WHERE token_hash=$1',[digest(token)]);const res=respond({ok:true});res.cookies.set(cookieName,'',{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:0});return res;}
 await store.expire();const result=await store.action(user,b.action,b.data);return respond({ok:true,...result});
 }catch(error){return failure(error);}}
