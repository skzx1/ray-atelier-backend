import {NextRequest} from 'next/server';
import {orderAccess,privateJson,orderFailure} from '@/lib/order-api';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:NextRequest,{params}:{params:Promise<{id:string}>}){try{const {id}=await params;const {queries,user}=await orderAccess(request);return privateJson(await queries.detail(user,Number(id)));}catch(e){return orderFailure(e);}}
