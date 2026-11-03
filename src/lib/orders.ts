import {z} from 'zod';
import {one,type DB} from './db';
import {AppError,id,requireUser,requireRole} from './security';
import {statusLabels,methodLabels,type User,type Order,type OrdersPage,type OrderReport,type OrderReportRow} from './types';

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
 const args:unknown[]=[],where:string[]=['o.archived_at IS NULL'];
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
export async function hydrateOrders(db:DB,orders:Order[]):Promise<Order[]>{
 if(!orders.length)return [];
 const ids=orders.map(o=>o.order_id);
 const items=(await db.query<Row>('SELECT s.*,i.*,s.size_cm::float8 AS size_cm,p.species_name FROM stingrays s JOIN species p USING(species_id) JOIN order_items i USING(stingray_id) WHERE order_id=ANY($1::integer[]) ORDER BY order_item_id',[ids])).rows;
 const payments=(await db.query<Row>('SELECT * FROM payments WHERE order_id=ANY($1::integer[])',[ids])).rows;
 const deliveries=(await db.query<Row>('SELECT * FROM deliveries WHERE order_id=ANY($1::integer[])',[ids])).rows;
 const refunds=(await db.query<Row>('SELECT r.*,p.order_id FROM refunds r JOIN payments p USING(payment_id) WHERE p.order_id=ANY($1::integer[])',[ids])).rows;
 return orders.map(o=>({...o,items:items.filter(i=>i.order_id===o.order_id) as Order['items'],payment:(payments.find(p=>p.order_id===o.order_id) as Order['payment'])??null,delivery:(deliveries.find(d=>d.order_id===o.order_id) as Order['delivery'])??null,refund:(refunds.find(r=>r.order_id===o.order_id) as Order['refund'])??null}));
}
export class OrderQueries {
 constructor(private db:DB){}
 async list(user:User|null,input:unknown={}):Promise<OrdersPage>{
  const query=orderQuerySchema.parse(input),where=orderConditions(user,query);
  const result=await one<{total:number}>(this.db,'SELECT count(*)::integer total FROM orders o JOIN users u ON u.user_id=o.customer_id'+where.sql,where.args);
  const total=result!.total,pageSize=20,pages=Math.max(1,Math.ceil(total/pageSize)),page=Math.min(query.page,pages);
  const args=[...where.args,pageSize,(page-1)*pageSize];
  const orders=(await this.db.query<Order>(orderSelect+where.sql+` ORDER BY o.order_id DESC LIMIT $${args.length-1} OFFSET $${args.length}`,args)).rows;
  return {orders:await hydrateOrders(this.db,orders),total,page,page_size:pageSize,pages};
 }
 async detail(user:User|null,orderId:unknown):Promise<Order>{
  const u=requireUser(user),order=id.parse(orderId);
  const args=u.role==='customer'?[order,u.user_id]:[order];
  const o=await one<Order>(this.db,orderSelect+' WHERE o.archived_at IS NULL AND o.order_id=$1'+(u.role==='customer'?' AND o.customer_id=$2':''),args);
  if(!o)throw new AppError('ไม่พบคำสั่งซื้อ',404);
  return (await hydrateOrders(this.db,[o]))[0];
 }
 async report(user:User|null,input:unknown={}):Promise<OrderReport>{
  requireRole(user,'seller');const query=orderQuerySchema.parse(input),where=orderConditions(user,query);
  const rows=(await this.db.query<OrderReportRow>('SELECT o.order_id,o.order_date,u.full_name,o.total_satang,o.order_status,o.receiving_method FROM orders o JOIN users u ON u.user_id=o.customer_id'+where.sql+' ORDER BY o.order_id DESC',where.args)).rows;
  return {rows,count:rows.length,total_satang:rows.reduce((sum,o)=>sum+o.total_satang,0),filters:{scope:query.scope,status:query.status,q:query.q}};
 }
 async csv(user:User|null,input:unknown={}):Promise<string>{
  requireRole(user,'seller');const query=orderQuerySchema.parse(input),where=orderConditions(user,query);
  const rows=(await this.db.query<Order>(orderSelect+where.sql+' ORDER BY o.order_id DESC',where.args)).rows;
  const values=[['หมายเลข','วันที่','ลูกค้า','ยอดบาท','สถานะ','วิธีรับ'],...rows.map(o=>[
   'RAY-'+String(o.order_id).padStart(5,'0'),new Date(o.order_date).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'}),o.full_name,(o.total_satang/100).toFixed(2),statusLabels[o.order_status],methodLabels[o.receiving_method]
  ])];
  return '\uFEFF'+values.map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
 }
}
export function csvCell(value:unknown){let s=String(value??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
