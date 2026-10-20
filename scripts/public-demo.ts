import {randomUUID} from 'node:crypto';
import {one,type DB} from '../src/lib/db';
import {hashPassword} from '../src/lib/security';
import {demoAccounts} from '../src/lib/demo';
import {today} from '../src/lib/types';

/** Populate only an empty store; never reset or delete existing data. */
export async function seedPublicDemo(db:DB,receipt:Buffer){
 const hashes={seller:await hashPassword(demoAccounts.seller.password),customer:await hashPassword(demoAccounts.customer.password)};
 return db.transaction(async tx=>{
  const settings=await one<{settings:{demo_mode?:boolean}}>(tx,'SELECT settings FROM shop_settings WHERE id=1 FOR UPDATE');
  if(settings?.settings.demo_mode){return {created:false};}
  const existing=await one<{count:number}>(tx,"SELECT ((SELECT count(*) FROM stingrays)+(SELECT count(*) FROM orders)+(SELECT count(*) FROM users WHERE username!='owner'))::integer AS count");
  if(existing?.count)throw new Error('Public demo requires an empty store. Existing data preserved.');
  const users:Record<string,number>={};
  for(const role of ['seller','customer'] as const){
   const account=demoAccounts[role];
   const u=await one<{user_id:number}>(tx,'INSERT INTO users(username,password_hash,full_name,phone,address,role) VALUES($1,$2,$3,$4,$5,$6) RETURNING user_id',[account.username,hashes[role],role==='seller'?'คนขายทดลอง · Ray Atelier':'ลูกค้าทดลอง · คุณเมฆ',role==='seller'?'0800000090':'0800000091','ข้อมูลสมมติ · จุดรับทดลอง กรุงเทพมหานคร',role]);
   users[role]=u!.user_id;
   if(role==='customer')await tx.query('INSERT INTO carts(user_id) VALUES($1)',[u!.user_id]);
  }
  const speciesIds:number[]=[];
  for(const [name,description] of [['Black Diamond','ตัวอย่างลายจุดสีอ่อนบนพื้นเข้ม'],['Pearl','ตัวอย่างลายจุดโทนมุกและครีม'],['Motoro','ตัวอย่างลายวงกลมโทนทองและน้ำตาล']]){
   const sp=await one<{species_id:number}>(tx,'INSERT INTO species(species_name,description) VALUES($1,$2) ON CONFLICT(species_name) DO UPDATE SET description=excluded.description RETURNING species_id',[name,description]);speciesIds.push(sp!.species_id);
  }
  const prices=[28000,18500,6500,35000,22000,8900,42000,26000,10500,48000,31500,12800];
  for(let i=0;i<12;i++)await tx.query('INSERT INTO stingrays(species_id,gender,size_cm,price_satang,description) VALUES($1,$2,$3,$4,$5)',[speciesIds[i%3],i%2?'male':'female',14+i*2,prices[i]*100,`กระเบนตัวอย่าง ${['Black Diamond','Pearl','Motoro'][i%3]} · จาน ${14+i*2} ซม. · ใช้ทดลองเลือกซื้อและนัดรับเท่านั้น ภาพเป็นภาพประกอบ ราคาไม่ใช่ข้อเสนอขายจริง`]);
  const deliveryDate=new Date(today()+'T12:00:00+07:00');deliveryDate.setUTCDate(deliveryDate.getUTCDate()+3);const date=deliveryDate.toISOString().slice(0,10);
  for(let i=0;i<7;i++){const d=new Date(today()+'T12:00:00+07:00');d.setUTCDate(d.getUTCDate()+i);await tx.query('INSERT INTO seller_schedule VALUES($1,true) ON CONFLICT(schedule_date) DO NOTHING',[d.toISOString().slice(0,10)]);}
  for(const [i,status] of ['pending_payment','ready','completed'].entries()){
   const price=[12500,24000,32000][i]*100;
   const fish=await one<{stingray_id:number}>(tx,'INSERT INTO stingrays(species_id,gender,size_cm,price_satang,status,description) VALUES($1,$2,$3,$4,$5,$6) RETURNING stingray_id',[speciesIds[i],'female',18+i*3,price,i===0?'reserved':'sold','ปลาในคำสั่งซื้อตัวอย่าง · ข้อมูลสาธิต']);
   const o=await one<{order_id:number}>(tx,"INSERT INTO orders(customer_id,total_satang,shipping_address,requested_date,receiving_method,order_status,reservation_expiry,order_date) VALUES($1,$2,$3,$4,'pickup',$5,now()+interval '30 minutes',now()-($6::integer*interval '1 day')) RETURNING order_id",[users.customer,price,'จุดรับทดลอง · ไม่มีการส่งปลาจริง',i===2?today():date,status,i]);
   await tx.query('INSERT INTO order_items(order_id,stingray_id,price_satang) VALUES($1,$2,$3)',[o!.order_id,fish!.stingray_id,price]);
   const upload=randomUUID();await tx.query("INSERT INTO uploads(upload_id,owner_id,purpose,mime_type,file_bytes) VALUES($1,$2,'payment','image/png',$3)",[upload,users.customer,receipt]);
   await tx.query('INSERT INTO payments(order_id,amount_satang,evidence_path,payment_status,verified_by,verified_at) VALUES($1,$2,$3,$4,$5,$6)',[o!.order_id,price,'/api/files/'+upload,i===0?'pending':'verified',i===0?null:users.seller,i===0?null:new Date()]);
   if(i===0)await tx.query("INSERT INTO fish_reservations VALUES($1,$2,now()+interval '30 minutes')",[fish!.stingray_id,o!.order_id]);
   if(i===2)await tx.query("INSERT INTO deliveries(order_id,delivery_method,delivery_status,scheduled_date,shipped_at,received_at) VALUES($1,'pickup','completed',$2,now()-interval '1 day',now()-interval '1 day')",[o!.order_id,today()]);
   await tx.query('INSERT INTO notifications(user_id,order_id,message) VALUES($1,$2,$3)',[users.customer,o!.order_id,['คำสั่งซื้อตัวอย่าง · หลักฐานจำลองรอตรวจ','คำสั่งซื้อตัวอย่าง · แพ็คแล้ว พร้อมรับที่ร้าน','คำสั่งซื้อตัวอย่าง · รับปลาและปิดรายการแล้ว'][i]]);
   await tx.query("INSERT INTO audit_logs(actor_id,entity_name,entity_id,action) VALUES($1,'orders',$2,'demo_fixture')",[users.seller,o!.order_id]);
  }
  await tx.query('UPDATE shop_settings SET settings=settings||$1::jsonb WHERE id=1',[JSON.stringify({demo_mode:true,shop_description:'พบกระเบนลายสวยในคอลเลกชันตัวอย่าง เลือกรายตัว นัดรับ และลองติดตามทุกขั้นตอน',bank_name:'DEMO · ห้ามโอนเงินจริง',account_name:'บัญชีสมมติสำหรับสาธิต',account_number:'DEMO-NO-TRANSFER',contact_phone:'DEMO-NO-CALL',pickup_address:'ร้านสาธิตออนไลน์ · ไม่มีหน้าร้านหรือการขายจริง',accepting_orders:true})]);
  return {created:true,available_fish:12,sample_orders:3};
 });
}
