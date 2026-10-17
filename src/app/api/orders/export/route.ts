import {NextRequest} from 'next/server';
import {orderAccess,orderFailure} from '@/lib/order-api';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:NextRequest){try{const {queries,user}=await orderAccess(request);const csv=await queries.csv(user,Object.fromEntries(request.nextUrl.searchParams));return new Response(csv,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="ray-orders.csv"','Cache-Control':'private, no-store'}});}catch(e){return orderFailure(e);}}
