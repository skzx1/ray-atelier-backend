import {type DB,one} from '../src/lib/db';
import type {Settings} from '../src/lib/types';
export type ArchivePlan={usernames:string[];fish_ids:number[];schedule_dates:string[];species_ids:number[]};
export async function activateProduction(db:DB,plan:ArchivePlan,settings:Settings){
 return db.transaction(async tx=>{
  await tx.query('SELECT id FROM shop_settings WHERE id=1 FOR UPDATE');
  if(await one(tx,"SELECT version FROM schema_migrations WHERE version='production-20261104'"))return {already_applied:true};
  const users=(await tx.query<{user_id:number;role:string;username:string}>('SELECT user_id,role,username FROM users WHERE username=ANY($1::text[]) FOR UPDATE',[plan.usernames])).rows;
  if(users.some(u=>u.username==='owner'))throw new Error('Owner cannot be archived');
  if(!await one(tx,"SELECT user_id FROM users WHERE role='seller' AND archived_at IS NULL AND NOT(username=ANY($1::text[]))",[plan.usernames]))throw new Error('An active shop owner is required');
  const ids=users.map(u=>u.user_id);
  if(await one(tx,'SELECT 1 FROM order_items i JOIN orders o USING(order_id) WHERE i.stingray_id=ANY($1::integer[]) AND NOT(o.customer_id=ANY($2::integer[])) AND o.archived_at IS NULL LIMIT 1',[plan.fish_ids,ids]))throw new Error('A real order references the selected fish; review the plan');
  await tx.query('UPDATE users SET archived_at=coalesce(archived_at,now()) WHERE user_id=ANY($1::integer[])',[ids]);
  await tx.query('DELETE FROM sessions WHERE user_id=ANY($1::integer[])',[ids]);
  await tx.query('UPDATE orders SET archived_at=coalesce(archived_at,now()) WHERE customer_id=ANY($1::integer[])',[ids]);
  await tx.query('UPDATE stingrays SET archived_at=coalesce(archived_at,now()) WHERE stingray_id=ANY($1::integer[])',[plan.fish_ids]);
  await tx.query('UPDATE species SET archived_at=coalesce(archived_at,now()) WHERE species_id=ANY($1::integer[])',[plan.species_ids]);
  await tx.query('UPDATE seller_schedule SET archived_at=coalesce(archived_at,now()) WHERE schedule_date=ANY($1::date[])',[plan.schedule_dates]);
  await tx.query("UPDATE uploads SET archived_at=coalesce(archived_at,now()) WHERE owner_id=ANY($1::integer[]) OR '/api/files/'||upload_id::text IN (SELECT image_path FROM stingrays WHERE archived_at IS NOT NULL UNION SELECT p.evidence_path FROM payments p JOIN orders o USING(order_id) WHERE o.archived_at IS NOT NULL UNION SELECT r.evidence_path FROM refunds r JOIN payments p USING(payment_id) JOIN orders o USING(order_id) WHERE o.archived_at IS NOT NULL)",[ids]);
  for(const [name,description] of [['Black Diamond','ปลากระเบนลายจุดสำหรับการเลี้ยงในระบบน้ำจืด'],['Pearl','ลวดลายสีอ่อนและรูปแบบจุดเฉพาะตัว'],['Motoro','ลายจุดวงกลมบนพื้นสีน้ำตาล']])await tx.query('UPDATE species SET description=$1 WHERE species_name=$2 AND archived_at IS NULL',[description,name]);
  await tx.query('UPDATE shop_settings SET settings=$1::jsonb WHERE id=1',[JSON.stringify(settings)]);
  await tx.query("INSERT INTO schema_migrations(version) VALUES('production-20261104')");
  return {archived_accounts:ids.length,archived_fish:plan.fish_ids.length};
 });
}
