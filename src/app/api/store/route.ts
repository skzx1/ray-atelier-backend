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
