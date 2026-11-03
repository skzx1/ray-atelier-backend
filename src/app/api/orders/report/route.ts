import {NextRequest} from 'next/server';
import {orderAccess,orderFailure,privateJson} from '@/lib/order-api';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:NextRequest){try{const {queries,user}=await orderAccess(request);return privateJson(await queries.report(user,Object.fromEntries(request.nextUrl.searchParams)));}catch(e){return orderFailure(e);}}
