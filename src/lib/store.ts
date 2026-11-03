import { z } from 'zod';
import { one, type DB } from './db';
import { AppError, id, text, requireRole, requireUser, hashPassword, checkPassword } from './security';
import { today, type User, type Order, type Settings, type Data, type Fish, type Species, type Notice, type Report } from './types';
import {hydrateOrders} from './orders';
type Row=Record<string,any>;
const receiving=z.object({method:z.enum(['pickup','self_delivery','bus']),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),address:text});
const fishInput=z.object({species_id:id,gender:z.enum(['male','female','unknown']),size_cm:z.number().positive().max(300),price_satang:z.number().int().positive().max(200000000),description:z.string().trim().max(2000),image_path:z.string().nullable(),video_path:z.union([z.literal(''),z.url().refine(s=>s.startsWith('https://'),'ใช้ URL แบบ https')]).nullable(),health:z.enum(['healthy','unfit']),status:z.enum(['available','inactive'])});
export class Store {
 constructor(public db:DB){}
 async audit(tx:DB,actor:number|null,entity:string,entityId:number,action:string){await tx.query('INSERT INTO audit_logs(actor_id,entity_name,entity_id,action) VALUES($1,$2,$3,$4)',[actor,entity,entityId,action]);}
 async notify(tx:DB,o:Row,message:string){await tx.query('INSERT INTO notifications(user_id,order_id,message) VALUES($1,$2,$3)',[o.customer_id,o.order_id,message]);}
 async settings(tx=this.db){return (await one<{settings:Settings}>(tx,'SELECT settings FROM shop_settings WHERE id=1'))!.settings;}
 async lockOrder(tx:DB,user:User,orderId:number){const o=await one<Row>(tx,'SELECT * FROM orders WHERE order_id=$1 AND archived_at IS NULL FOR UPDATE',[orderId]);if(!o||(user.role==='customer'&&o.customer_id!==user.user_id))throw new AppError('ไม่พบคำสั่งซื้อ',404);return o;}
 async validateReceiving(tx:DB,data:z.infer<typeof receiving>){
  const d=new Date(data.date+'T12:00:00+07:00');
  if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==data.date||data.date<today())throw new AppError('กรุณาเลือกวันนัดหมายตั้งแต่วันนี้');
  if(data.method==='self_delivery') {const s=await one<Row>(tx,'SELECT is_available FROM seller_schedule WHERE schedule_date=$1 AND archived_at IS NULL FOR SHARE',[data.date]);if(!s?.is_available)throw new AppError('คนขายไม่ว่างในวันที่เลือก กรุณาเลือกวันอื่นหรือวิธีรับอื่น');}
 }
 async uploadPath(tx:DB,user:User,path:string|null,purpose:string){if(!path)throw new AppError('กรุณาแนบรูปภาพ');const m=path.match(/^\/api\/files\/([0-9a-f-]{36})$/i);if(!m)throw new AppError('รูปภาพไม่ถูกต้อง');const f=await one<Row>(tx,'SELECT owner_id,purpose FROM uploads WHERE upload_id=$1 AND archived_at IS NULL',[m[1]]);if(!f||f.owner_id!==user.user_id||f.purpose!==purpose)throw new AppError('ไม่มีสิทธิ์ใช้ไฟล์นี้',403);return path;}
 async expire(){return this.db.transaction(async tx=>{
  const orders=(await tx.query<Row>("SELECT o.* FROM orders o WHERE archived_at IS NULL AND order_status='pending_payment' AND reservation_expiry<now() AND NOT EXISTS(SELECT 1 FROM payments p WHERE p.order_id=o.order_id AND p.payment_status IN ('pending','verified')) ORDER BY order_id FOR UPDATE SKIP LOCKED LIMIT 100")).rows;
  for(const o of orders)await this.cancelLocked(tx,null,o,'หมดเวลาจอง');return orders.length;
 });}
 async cancelLocked(tx:DB,actor:number|null,o:Row,reason:string){
  const p=await one<Row>(tx,'SELECT * FROM payments WHERE order_id=$1',[o.order_id]);
  if(p?.payment_status==='pending')throw new AppError('มีหลักฐานรอตรวจ กรุณาตรวจหลักฐานก่อนยกเลิก');
  if(p?.payment_status==='verified')await tx.query('INSERT INTO refunds(payment_id,amount_satang) VALUES($1,$2)',[p.payment_id,p.amount_satang]);
  await tx.query("UPDATE orders SET order_status='cancelled' WHERE order_id=$1",[o.order_id]);
  await tx.query('DELETE FROM fish_reservations WHERE order_id=$1',[o.order_id]);
  await tx.query("UPDATE stingrays SET status=CASE WHEN health='healthy' THEN 'available' ELSE 'inactive' END WHERE stingray_id IN(SELECT stingray_id FROM order_items WHERE order_id=$1)",[o.order_id]);
  await this.notify(tx,o,reason+(p?.payment_status==='verified'?' · รอคนขายคืนเงิน':''));await this.audit(tx,actor,'orders',o.order_id,reason);
 }
 async action(user:User|null,action:string,input:unknown):Promise<Row> {
  const b=z.record(z.string(),z.unknown()).parse(input);
  const u=requireUser(user);
  if(action==='password') {
   const d=z.object({current_password:z.string().min(1).max(128),new_password:z.string().min(10).max(128)}).parse(b);
   await this.db.transaction(async tx=>{const account=await one<{password_hash:string}>(tx,'SELECT password_hash FROM users WHERE user_id=$1 FOR UPDATE',[u.user_id]);if(!account||!await checkPassword(d.current_password,account.password_hash))throw new AppError('รหัสผ่านเดิมไม่ถูกต้อง');await tx.query('UPDATE users SET password_hash=$1 WHERE user_id=$2',[await hashPassword(d.new_password),u.user_id]);await tx.query('DELETE FROM sessions WHERE user_id=$1',[u.user_id]);await this.audit(tx,u.user_id,'users',u.user_id,'password_change');});return {};
  }
  if(action==='profile') {const p=z.object({full_name:text.max(100),phone:z.string().regex(/^0[0-9]{8,9}$/),address:text}).parse(b);await this.db.query('UPDATE users SET full_name=$1,phone=$2,address=$3 WHERE user_id=$4',[p.full_name,p.phone,p.address,u.user_id]);return {};}
  if(action==='notification_read'){const notice=id.parse(b.id);await this.db.query('UPDATE notifications SET is_read=true WHERE notification_id=$1 AND user_id=$2',[notice,u.user_id]);return {};}
  if(action==='cart_add'||action==='cart_remove'){
   requireRole(u,'customer');const fish=id.parse(b.id);
   await this.db.transaction(async tx=>{const c=await one<Row>(tx,'SELECT cart_id FROM carts WHERE user_id=$1 FOR UPDATE',[u.user_id]);
    if(action==='cart_add'){const f=await one<Row>(tx,"SELECT stingray_id FROM stingrays WHERE stingray_id=$1 AND archived_at IS NULL AND status='available' AND health='healthy' FOR SHARE",[fish]);if(!f)throw new AppError('ปลาตัวนี้ไม่พร้อมขายแล้ว');await tx.query('INSERT INTO cart_items(cart_id,stingray_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[c!.cart_id,fish]);}
    else await tx.query('DELETE FROM cart_items WHERE cart_id=$1 AND stingray_id=$2',[c!.cart_id,fish]);
   });return {};
  }
  if(action==='checkout'){
   requireRole(u,'customer');const d=receiving.parse(b);const result=await this.db.transaction(async tx=>{
    const settings=await this.settings(tx);if(!settings.accepting_orders)throw new AppError('ร้านยังไม่เปิดรับคำสั่งซื้อ');
    await this.validateReceiving(tx,d);
    const c=await one<Row>(tx,'SELECT cart_id FROM carts WHERE user_id=$1 FOR UPDATE',[u.user_id]);
    const fish=(await tx.query<Row>('SELECT s.* FROM cart_items ci JOIN stingrays s USING(stingray_id) WHERE cart_id=$1 ORDER BY stingray_id FOR UPDATE OF s',[c!.cart_id])).rows;
    if(!fish.length)throw new AppError('ตะกร้ายังว่าง');if(fish.length>30)throw new AppError('สั่งซื้อได้ไม่เกิน 30 ตัวต่อครั้ง');if(fish.some(f=>f.status!=='available'||f.health!=='healthy'))throw new AppError('มีปลาที่ไม่พร้อมขาย กรุณานำออกจากตะกร้า');
    const total=fish.reduce((sum,f)=>sum+f.price_satang,0);if(total>2000000000)throw new AppError('ยอดคำสั่งซื้อสูงเกินกำหนด');
    const o=await one<Row>(tx,"INSERT INTO orders(customer_id,total_satang,shipping_address,requested_date,receiving_method,reservation_expiry) VALUES($1,$2,$3,$4,$5,now()+interval '30 minutes') RETURNING *",[u.user_id,total,d.address,d.date,d.method]);
    for(const f of fish){await tx.query("UPDATE stingrays SET status='reserved' WHERE stingray_id=$1 AND archived_at IS NULL",[f.stingray_id]);await tx.query('INSERT INTO fish_reservations VALUES($1,$2,$3)',[f.stingray_id,o!.order_id,o!.reservation_expiry]);await tx.query('INSERT INTO order_items(order_id,stingray_id,price_satang) VALUES($1,$2,$3)',[o!.order_id,f.stingray_id,f.price_satang]);}
    await tx.query('DELETE FROM cart_items WHERE cart_id=$1',[c!.cart_id]);await this.notify(tx,o!,'จองปลาแล้ว กรุณาแนบหลักฐานชำระเงินภายใน 30 นาที');await this.audit(tx,u.user_id,'orders',o!.order_id,'checkout');return {order_id:o!.order_id};
   });return result;
  }
  if(action==='payment_submit'){
   requireRole(u,'customer');const orderId=id.parse(b.id);const evidence=text.parse(b.evidence_path);
   await this.db.transaction(async tx=>{const o=await this.lockOrder(tx,u,orderId);if(o.order_status!=='pending_payment')throw new AppError('คำสั่งซื้อไม่อยู่ในสถานะรอชำระ');if(new Date(o.reservation_expiry).getTime()<Date.now())throw new AppError('หมดเวลาจองแล้ว กรุณาติดต่อคนขายหากโอนเงินไปแล้ว');await this.uploadPath(tx,u,evidence,'payment');
    const p=await one<Row>(tx,'SELECT * FROM payments WHERE order_id=$1',[orderId]);if(p&&p.payment_status!=='failed')throw new AppError('ส่งหลักฐานแล้ว กรุณารอคนขายตรวจ');
    await tx.query("INSERT INTO payments(order_id,amount_satang,evidence_path) VALUES($1,$2,$3) ON CONFLICT(order_id) DO UPDATE SET amount_satang=excluded.amount_satang,evidence_path=excluded.evidence_path,payment_status='pending',payment_date=now(),verified_by=null,verified_at=null",[orderId,o.total_satang,evidence]);await this.audit(tx,u.user_id,'orders',orderId,'submit_payment');await this.notify(tx,o,'ได้รับหลักฐานแล้ว กำลังรอคนขายตรวจสอบ');
   });return {};
  }
  if(action==='receipt'||action==='cancel'){
   const orderId=id.parse(b.id);await this.db.transaction(async tx=>{const o=await this.lockOrder(tx,u,orderId);
    if(action==='cancel'){if(u.role==='customer'&&o.order_status!=='pending_payment')throw new AppError('รายการที่ชำระแล้วต้องให้คนขายอนุมัติยกเลิก');if(!['pending_payment','paid','packing','ready'].includes(o.order_status))throw new AppError('ไม่สามารถยกเลิกหลังเริ่มส่งมอบ');await this.cancelLocked(tx,u.user_id,o,'ยกเลิกคำสั่งซื้อ');}
    else{requireRole(u,'customer');const d=await one<Row>(tx,'SELECT * FROM deliveries WHERE order_id=$1',[orderId]);if(!d||!['delivered','handed_to_carrier'].includes(d.delivery_status)||!['shipping','delivered'].includes(o.order_status))throw new AppError('ยังไม่อยู่ในขั้นตอนยืนยันรับปลา');await tx.query("UPDATE deliveries SET delivery_status='completed',received_at=now() WHERE order_id=$1",[orderId]);await tx.query("UPDATE orders SET order_status='completed' WHERE order_id=$1",[orderId]);await this.notify(tx,o,'ยืนยันรับปลาแล้ว ขอบคุณที่เลือกซื้อกับเรา');await this.audit(tx,u.user_id,'orders',orderId,'receipt');}
   });return {};
  }
  requireRole(u,'seller');
  if(action==='species_save'){const d=z.object({name:text.max(100),description:z.string().trim().max(1000)}).parse(b);const speciesId=b.id?id.parse(b.id):null;await this.db.transaction(async tx=>{if(speciesId){const r=await tx.query('UPDATE species SET species_name=$1,description=$2 WHERE species_id=$3 AND archived_at IS NULL',[d.name,d.description,speciesId]);if(!r.rowCount)throw new AppError('ไม่พบสายพันธุ์');await this.audit(tx,u.user_id,'species',speciesId,'update');}else{const s=await one<Row>(tx,'INSERT INTO species(species_name,description) VALUES($1,$2) RETURNING species_id',[d.name,d.description]);await this.audit(tx,u.user_id,'species',s!.species_id,'create');}});return {};}
  if(action==='fish_save'){
   const d=fishInput.parse(b);if(!await one(this.db,'SELECT species_id FROM species WHERE species_id=$1 AND archived_at IS NULL',[d.species_id]))throw new AppError('ไม่พบสายพันธุ์');const fishId=b.id?id.parse(b.id):null;
   await this.db.transaction(async tx=>{if(d.image_path){const old=fishId?await one<Row>(tx,'SELECT image_path FROM stingrays WHERE stingray_id=$1',[fishId]):null;if(old?.image_path!==d.image_path)await this.uploadPath(tx,u,d.image_path,'fish');}
    if(fishId){const f=await one<Row>(tx,'SELECT * FROM stingrays WHERE stingray_id=$1 AND archived_at IS NULL FOR UPDATE',[fishId]);if(!f)throw new AppError('ไม่พบปลา');if(['reserved','sold'].includes(f.status))throw new AppError('แก้รายละเอียดปลาที่จองหรือขายแล้วไม่ได้ ใช้ปุ่มแจ้งปัญหาสุขภาพแทน');
     await tx.query('UPDATE stingrays SET species_id=$1,gender=$2,size_cm=$3,price_satang=$4,description=$5,image_path=$6,video_path=$7,health=$8,status=$9 WHERE stingray_id=$10',[d.species_id,d.gender,d.size_cm,d.price_satang,d.description,d.image_path,d.video_path||null,d.health,d.health==='unfit'?'inactive':d.status,fishId]);await this.audit(tx,u.user_id,'stingrays',fishId,'update');
    }else{const f=await one<Row>(tx,'INSERT INTO stingrays(species_id,gender,size_cm,price_satang,description,image_path,video_path,health,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING stingray_id',[d.species_id,d.gender,d.size_cm,d.price_satang,d.description,d.image_path,d.video_path||null,d.health,d.health==='unfit'?'inactive':d.status]);await this.audit(tx,u.user_id,'stingrays',f!.stingray_id,'create');}
   });return {};
  }
  if(action==='fish_unfit'){const fishId=id.parse(b.id);await this.db.transaction(async tx=>{const r=await tx.query("UPDATE stingrays SET health='unfit',status=CASE WHEN status='available' THEN 'inactive' ELSE status END WHERE stingray_id=$1 AND archived_at IS NULL",[fishId]);if(!r.rowCount)throw new AppError('ไม่พบปลา');await this.audit(tx,u.user_id,'stingrays',fishId,'unfit');});return {};}
  if(action==='schedule'){const d=z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),available:z.boolean()}).parse(b);if(d.date<today())throw new AppError('เลือกวันตั้งแต่วันนี้');await this.db.transaction(async tx=>{await tx.query('INSERT INTO seller_schedule(schedule_date,is_available) VALUES($1,$2) ON CONFLICT(schedule_date) DO UPDATE SET is_available=excluded.is_available,archived_at=null',[d.date,d.available]);await this.audit(tx,u.user_id,'seller_schedule',0,d.date+':'+d.available);});return {};}
  if(action==='settings'){
   const d=z.object({shop_name:text.max(80),shop_description:text.max(300),bank_name:z.string().trim().max(80),account_name:z.string().trim().max(100),account_number:z.string().trim().max(30),contact_phone:z.string().trim().max(30),pickup_address:z.string().trim().max(500),accepting_orders:z.boolean()}).parse(b);
   if(d.accepting_orders&&(!d.bank_name||!d.account_name||!d.account_number||!d.contact_phone||!d.pickup_address))throw new AppError('กรอกข้อมูลรับโอน เบอร์ติดต่อ และที่อยู่ร้านก่อนเปิดรับคำสั่งซื้อ');
   await this.db.transaction(async tx=>{await tx.query('UPDATE shop_settings SET settings=$1::jsonb WHERE id=1',[JSON.stringify(d)]);await this.audit(tx,u.user_id,'shop_settings',1,'update');});return {};
  }
  const orderId=id.parse(b.id);
  await this.db.transaction(async tx=>{const o=await this.lockOrder(tx,u,orderId);
   if(action==='verify'){
    const approve=z.boolean().parse(b.approve);const p=await one<Row>(tx,'SELECT * FROM payments WHERE order_id=$1',[orderId]);if(o.order_status!=='pending_payment'||p?.payment_status!=='pending'||p.amount_satang!==o.total_satang)throw new AppError('รายการนี้ไม่ได้รอตรวจหลักฐาน');
    await tx.query('UPDATE payments SET payment_status=$1,verified_by=$2,verified_at=now() WHERE order_id=$3',[approve?'verified':'failed',u.user_id,orderId]);
    if(approve){await tx.query("UPDATE orders SET order_status='paid' WHERE order_id=$1",[orderId]);await tx.query('DELETE FROM fish_reservations WHERE order_id=$1',[orderId]);await tx.query("UPDATE stingrays SET status='sold' WHERE stingray_id IN(SELECT stingray_id FROM order_items WHERE order_id=$1)",[orderId]);}
    await this.notify(tx,o,approve?'ตรวจสอบยอดโอนแล้ว ชำระเงินสำเร็จ':'หลักฐานไม่ผ่าน กรุณาติดต่อร้านและส่งใหม่ก่อนหมดเวลาจอง');
   }else if(action==='pack'){
    const complete=z.boolean().parse(b.complete);if(!['paid','packing'].includes(o.order_status)||(complete&&o.order_status!=='packing'))throw new AppError('สถานะไม่พร้อมสำหรับการแพ็ค');
    const fish=(await tx.query<Row>('SELECT s.health FROM stingrays s JOIN order_items i USING(stingray_id) WHERE order_id=$1 FOR SHARE OF s',[orderId])).rows;if(fish.some(f=>f.health!=='healthy'))throw new AppError('ปลามีปัญหาสุขภาพ กรุณาติดต่อผู้ซื้อและยกเลิกคืนเงิน');
    await tx.query('UPDATE orders SET order_status=$1 WHERE order_id=$2',[complete?'ready':'packing',orderId]);await this.notify(tx,o,complete?'แพ็คเสร็จแล้ว พร้อมส่งมอบ':'กำลังตรวจสุขภาพและแพ็คปลา');
   }else if(action==='receiving'){
    if(!['pending_payment','paid','packing','ready'].includes(o.order_status))throw new AppError('เปลี่ยนวิธีรับหลังเริ่มส่งมอบไม่ได้');const d=receiving.parse(b);await this.validateReceiving(tx,d);await tx.query('UPDATE orders SET receiving_method=$1,requested_date=$2,shipping_address=$3 WHERE order_id=$4',[d.method,d.date,d.address,orderId]);await this.notify(tx,o,'ร้านปรับวันนัดและวิธีรับตามที่ตกลงแล้ว');
   }else if(action==='dispatch'){
    if(o.order_status!=='ready')throw new AppError('ต้องแพ็คให้เสร็จก่อนส่งมอบ');
    const dispatchFish=(await tx.query<Row>('SELECT s.health FROM stingrays s JOIN order_items i USING(stingray_id) WHERE order_id=$1 FOR SHARE OF s',[orderId])).rows;if(dispatchFish.some(f=>f.health!=='healthy'))throw new AppError('ปลามีปัญหาสุขภาพ ไม่สามารถส่งมอบ');
    const route=o.receiving_method==='bus'?text.parse(b.route):null;const drop=o.receiving_method==='bus'?text.parse(b.dropoff_point):null;
    // Dispatch may happen on the agreed day after checkout; do not invalidate overdue paid orders.
    const state=o.receiving_method==='bus'?'handed_to_carrier':o.receiving_method==='pickup'?'packed':'shipping';
    await tx.query('INSERT INTO deliveries(order_id,delivery_method,delivery_status,scheduled_date,route,dropoff_point,shipped_at) VALUES($1,$2,$3,$4,$5,$6,now())',[orderId,o.receiving_method,state,o.requested_date,route,drop]);await tx.query("UPDATE orders SET order_status='shipping' WHERE order_id=$1",[orderId]);await this.notify(tx,o,drop?'ส่งให้ บขส. แล้ว · จุดรับ '+drop:state==='packed'?'พร้อมรับปลาที่ร้าน':'คนขายออกจัดส่งแล้ว');
   }else if(action==='delivered'){
    const d=await one<Row>(tx,'SELECT * FROM deliveries WHERE order_id=$1',[orderId]);if(o.order_status!=='shipping'||!d||d.delivery_method==='bus'||!['packed','shipping'].includes(d.delivery_status))throw new AppError('ยังไม่พร้อมยืนยันการส่งมอบ');await tx.query("UPDATE deliveries SET delivery_status='delivered' WHERE order_id=$1",[orderId]);await tx.query("UPDATE orders SET order_status='delivered' WHERE order_id=$1",[orderId]);await this.notify(tx,o,'ส่งมอบปลาแล้ว กรุณายืนยันรับปลา');
   }else if(action==='refund'){
    const evidence=await this.uploadPath(tx,u,text.parse(b.evidence_path),'refund');if(o.order_status!=='cancelled')throw new AppError('ต้องยกเลิกคำสั่งซื้อก่อนคืนเงิน');const r=await tx.query("UPDATE refunds SET refund_status='completed',evidence_path=$1,refunded_at=now() WHERE refund_status='pending' AND payment_id=(SELECT payment_id FROM payments WHERE order_id=$2)",[evidence,orderId]);if(r.rowCount!==1)throw new AppError('ไม่มีรายการคืนเงินค้าง');await this.notify(tx,o,'ร้านโอนคืนเงินแล้ว สามารถดูหลักฐานได้ในคำสั่งซื้อ');
   }else throw new AppError('ไม่พบคำสั่ง',404);
   await this.audit(tx,u.user_id,'orders',orderId,action+(typeof b.approve==='boolean'?':'+b.approve:''));
  });return {};
 }
 async state(user:User|null):Promise<Data>{
  const settings=await this.settings();
  const species=(await this.db.query<Species>('SELECT * FROM species WHERE archived_at IS NULL ORDER BY species_name')).rows;
  const select="SELECT s.*,s.size_cm::float8 AS size_cm,p.species_name FROM stingrays s JOIN species p USING(species_id)";
  const catalog=(await this.db.query<Fish>(select+" WHERE s.archived_at IS NULL AND status='available' AND health='healthy' ORDER BY stingray_id DESC LIMIT 300")).rows;
  const schedule=(await this.db.query<{schedule_date:string;is_available:boolean}>("SELECT to_char(schedule_date,'YYYY-MM-DD') AS schedule_date,is_available FROM seller_schedule WHERE archived_at IS NULL AND schedule_date>=current_date ORDER BY schedule_date LIMIT 120")).rows;
  const base:Data={user,catalog,species,cart:[],orders:[],notifications:[],schedule,settings,report:null,inventory:[],audit:[],work_queue:null};
  if(!user)return base;
  if(user.role==='customer'){
   base.cart=(await this.db.query<Fish>(select+' JOIN cart_items ci USING(stingray_id) JOIN carts c USING(cart_id) WHERE c.user_id=$1 AND s.archived_at IS NULL ORDER BY stingray_id',[user.user_id])).rows;
   base.notifications=(await this.db.query<Notice>('SELECT n.* FROM notifications n LEFT JOIN orders o USING(order_id) WHERE n.user_id=$1 AND (n.order_id IS NULL OR o.archived_at IS NULL) ORDER BY notification_id DESC LIMIT 100',[user.user_id])).rows;
  }else{
   base.inventory=(await this.db.query<Fish>(select+' WHERE s.archived_at IS NULL ORDER BY stingray_id DESC LIMIT 500')).rows;
   base.work_queue=await one<NonNullable<Data['work_queue']>>(this.db,"SELECT (SELECT count(*)::integer FROM payments p JOIN orders o USING(order_id) WHERE o.archived_at IS NULL AND payment_status='pending') pending_payments,(SELECT count(*)::integer FROM orders WHERE archived_at IS NULL AND order_status IN ('paid','packing','ready')) packing_orders,(SELECT count(*)::integer FROM refunds r JOIN payments p USING(payment_id) JOIN orders o USING(order_id) WHERE o.archived_at IS NULL AND refund_status='pending') pending_refunds")??null;
   const totals=await one<Report>(this.db,"SELECT (SELECT coalesce(sum(p.amount_satang),0)::float8 FROM payments p JOIN orders o USING(order_id) WHERE o.archived_at IS NULL AND payment_status='verified') received_satang,(SELECT coalesce(sum(r.amount_satang),0)::float8 FROM refunds r JOIN payments p USING(payment_id) JOIN orders o USING(order_id) WHERE o.archived_at IS NULL AND refund_status='completed') refunded_satang,(SELECT coalesce(sum(r.amount_satang),0)::float8 FROM refunds r JOIN payments p USING(payment_id) JOIN orders o USING(order_id) WHERE o.archived_at IS NULL AND refund_status='pending') pending_refund_satang,(SELECT count(*)::integer FROM orders WHERE archived_at IS NULL) order_count");
   base.report={...totals!,net_cash_satang:totals!.received_satang-totals!.refunded_satang,inventory:(await this.db.query<Report['inventory'][number]>('SELECT species_name,status,fish_count FROM v_inventory JOIN species USING(species_id) ORDER BY species_name,status')).rows};
   base.audit=(await this.db.query<Data['audit'][number]>('SELECT a.*,coalesce(u.full_name,\'ระบบ\') full_name FROM audit_logs a LEFT JOIN users u ON u.user_id=a.actor_id WHERE u.archived_at IS NULL AND NOT EXISTS(SELECT 1 FROM orders o WHERE a.entity_name=\'orders\' AND o.order_id=a.entity_id AND o.archived_at IS NOT NULL) ORDER BY audit_id DESC LIMIT 100')).rows;
  }
  const orders=(await this.db.query<Order>("SELECT o.*,to_char(requested_date,'YYYY-MM-DD') requested_date,u.full_name,u.phone FROM orders o JOIN users u ON u.user_id=o.customer_id "+(user.role==='customer'?'WHERE o.archived_at IS NULL AND customer_id=$1 ':'WHERE o.archived_at IS NULL ')+'ORDER BY order_id DESC LIMIT 20',user.role==='customer'?[user.user_id]:[])).rows;
  base.orders=await hydrateOrders(this.db,orders);
  return base;
 }
}
