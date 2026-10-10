import {z} from 'zod';
import {one,type DB} from './db';
import {AppError,id,requireUser,requireRole} from './security';
import {statusLabels,methodLabels,type User,type Order,type OrdersPage} from './types';

const statuses=['all','pending_payment','paid','packing','ready','shipping','delivered','completed','cancelled','pending'] as const;
export const orderQuerySchema=z.object({
 scope:z.enum(['all','payments','refunds']).default('all'),
 status:z.enum(statuses).default('all'),
 q:z.string().trim().max(80).default(''),
 page:z.coerce.number().int().min(1).max(1000000).default(1)
}).superRefine((value,ctx)=>{
 if(value.scope==='refunds'&&!['all','pending','completed'].includes(value.status))ctx.addIssue({code:'custom',message:'Invalid refund status',path:['status']});
 if(value.scope!=='refunds'&&value.status==='pending')ctx.addIssue({code:'custom',message:'Invalid order status',path:['status']});
});
export type OrderQuery=z.infer<typeof orderQuerySchema>;
type Row=Record<string,any>;
const orderSelect="SELECT o.*,to_char(o.requested_date,'YYYY-MM-DD') requested_date,u.full_name,u.phone FROM orders o JOIN users u ON u.user_id=o.customer_id";
export function orderConditions(user:User|null,query:OrderQuery){
 const u=requireUser(user);if(query.scope!=='all')requireRole(u,'seller');
 const args:unknown[]=[],where:string[]=[];
 const param=(value:unknown)=>{args.push(value);return '$'+args.length;};
 if(u.role==='customer')where.push('o.customer_id='+param(u.user_id));
 if(query.scope==='payments')where.push("EXISTS(SELECT 1 FROM payments p WHERE p.order_id=o.order_id AND p.payment_status='pending')");
 if(query.scope==='refunds'){
  const status=query.status==='all'?'':' AND r.refund_status='+param(query.status);
  where.push('EXISTS(SELECT 1 FROM payments p JOIN refunds r USING(payment_id) WHERE p.order_id=o.order_id'+status+')');
 }else if(query.status!=='all')where.push('o.order_status='+param(query.status));
 if(query.q){
  const q=param(query.q);
  where.push(`(strpos(lower(u.full_name),lower(${q}))>0 OR strpos(u.phone,${q})>0 OR o.order_id::text=${q} OR strpos('ray-'||lpad(o.order_id::text,greatest(5,length(o.order_id::text)),'0'),lower(${q}))>0)`);
 }
 return {sql:where.length?' WHERE '+where.join(' AND '):'',args};
}
