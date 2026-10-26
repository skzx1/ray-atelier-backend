import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { database } from '@/lib/db';
import { AppError, imageMime, sameOrigin, requireUser, sessionUser, rateLimit } from '@/lib/security';
export const runtime='nodejs';
export async function POST(request:NextRequest){try{
 sameOrigin(request);if(Number(request.headers.get('content-length')||0)>3200000)throw new AppError('รูปภาพต้องไม่เกิน 3 MB',413);
 const db=await database();const u=requireUser(await sessionUser(db,request.cookies.get('ray_session')?.value));await rateLimit(db,'upload:'+u.user_id,40);
 const form=await request.formData();const file=form.get('file');const purpose=form.get('purpose');
 if(!(file instanceof File)||file.size<12||file.size>3000000)throw new AppError('เลือกรูป JPG, PNG หรือ WebP ขนาดไม่เกิน 3 MB');
 if(!['fish','payment','refund'].includes(String(purpose))||(u.role==='customer'&&purpose!=='payment')||(u.role==='seller'&&purpose==='payment'))throw new AppError('ไม่มีสิทธิ์แนบไฟล์ประเภทนี้',403);
 const bytes=Buffer.from(await file.arrayBuffer());const mime=imageMime(bytes);const id=randomUUID();
 await db.query('INSERT INTO uploads(upload_id,owner_id,purpose,mime_type,file_bytes) VALUES($1,$2,$3,$4,$5)',[id,u.user_id,purpose,mime,bytes]);
 return NextResponse.json({path:'/api/files/'+id},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return NextResponse.json({error:e instanceof AppError?e.message:'อัปโหลดไม่สำเร็จ'},{status:e instanceof AppError?e.status:500});}}
