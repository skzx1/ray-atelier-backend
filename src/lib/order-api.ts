import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {database} from './db';
import {OrderQueries} from './orders';
import {AppError,requireUser,sessionUser} from './security';
import {Store} from './store';
export async function orderAccess(request:NextRequest){const db=await database();const user=requireUser(await sessionUser(db,request.cookies.get('ray_session')?.value));await new Store(db).expire();return {queries:new OrderQueries(db),user};}
export function privateJson(data:unknown,status=200){return NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});}
export function orderFailure(error:unknown){
 if(error instanceof AppError)return privateJson({error:error.message},error.status);
 if(error instanceof z.ZodError)return privateJson({error:'ตัวกรองหรือหมายเลขคำสั่งซื้อไม่ถูกต้อง'},400);
 console.error('Order request failed',{name:(error as Error)?.name,code:(error as {code?:string})?.code});
 return privateJson({error:'โหลดคำสั่งซื้อไม่สำเร็จ กรุณาลองใหม่'},500);
}
