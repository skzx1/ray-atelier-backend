import { NextRequest } from 'next/server';
import { database, one } from '@/lib/db';
import { sessionUser } from '@/lib/security';
export const runtime='nodejs';
export async function GET(request:NextRequest,{params}:{params:Promise<{id:string}>}){
 try{const {id}=await params;if(!/^[0-9a-f-]{36}$/i.test(id))return new Response('Not found',{status:404});
 const db=await database();const file=await one<{owner_id:number;purpose:string;mime_type:string;file_bytes:Buffer}>(db,'SELECT * FROM uploads WHERE upload_id=$1 AND archived_at IS NULL',[id]);if(!file)return new Response('Not found',{status:404});
 const path='/api/files/'+id;
 let publicFile=false;
 if(file.purpose==='fish')publicFile=!!await one(db,'SELECT stingray_id FROM stingrays WHERE image_path=$1 AND archived_at IS NULL',[path]);
 if(!publicFile){const u=await sessionUser(db,request.cookies.get('ray_session')?.value);let allowed=!!u&&(u.role==='seller'||u.user_id===file.owner_id);
  if(u&&!allowed&&file.purpose==='refund')allowed=!!await one(db,'SELECT o.order_id FROM refunds r JOIN payments p USING(payment_id) JOIN orders o USING(order_id) WHERE o.archived_at IS NULL AND r.evidence_path=$1 AND o.customer_id=$2',[path,u.user_id]);
  if(!allowed)return new Response('Not found',{status:404});}
 return new Response(new Uint8Array(file.file_bytes),{headers:{'Content-Type':file.mime_type,'Content-Length':String(file.file_bytes.length),'Cache-Control':publicFile?'public, max-age=3600':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
 }catch{return new Response('Unavailable',{status:503});}
}
