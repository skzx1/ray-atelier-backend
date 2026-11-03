# Ray Atelier Backend

API ร้าน Ray Atelier ใช้ Next.js Route Handlers, TypeScript และ PostgreSQL

ผู้ขายพิมพ์รายงานคำสั่งซื้อผ่าน GET /api/orders/report ได้ตามสถานะและคำค้น รวมทุกรายการที่ตรงเงื่อนไขโดยไม่แบ่งหน้าจอ และไม่รวมรายการที่เก็บประวัติ Session มีอายุ 30 วัน ต่ออายุรายวันเมื่อใช้งานผ่าน /api/store โดยคง HttpOnly และ Secure บน HTTPS การออกจากระบบเพิกถอน token ปัจจุบัน และการเปลี่ยนรหัสผ่านเพิกถอนทุก session

## เริ่มใช้งาน

ตั้ง `DATABASE_URL` และ `APP_URL` ใน `.env.local` หรือ secret ของโฮสต์ แล้วรัน:

```sh
npm ci
npm run db:migrate
npm run db:seed
npm run db:seller
npm run dev
```

`db:seed` เตรียมเฉพาะชื่อสายพันธุ์ ไม่สร้างปลา คำสั่งซื้อ หรือบัญชีลูกค้า `db:seller` ไม่แก้รหัสผ่านของเจ้าของร้านที่มีอยู่ รหัสที่สร้างครั้งแรกเก็บใน `.local-data/seller-access.txt` ห้าม commit ไฟล์นี้

## Production

ตั้ง origin ฝั่งหน้าเว็บเป็น `APP_URL` ใช้ HTTPS และเก็บ DATABASE_URL เป็น secret ระบบเก็บผู้ใช้ สต็อก คำสั่งซื้อ หลักฐาน และ session ใน PostgreSQL มี Dockerfile สำหรับ Vercel Container และ Docker Compose

ไม่มีการสร้างหลักฐานการเงินอัตโนมัติ ผู้ซื้อแนบหลักฐานจริง คนขายตรวจยอดในบัญชีก่อนอนุมัติ ตั้งธนาคาร ชื่อบัญชี เลขบัญชี เบอร์ติดต่อ และจุดรับให้ครบก่อนเปิดรับคำสั่งซื้อ

## เก็บประวัติ

`archived_at` ใน users, species, stingrays, orders, uploads และ seller_schedule ใช้ซ่อนข้อมูลที่ปิดใช้งาน ข้อมูลเดิมไม่ถูกลบ ยอดรายงาน คิวงาน CSV และการอ่านรายละเอียดกรองข้อมูลที่เก็บประวัติออก Session ของบัญชีที่ปิดใช้งานถูกเพิกถอน

`scripts/activate-production.ts path/to/private-plan.json` แสดงแผน เพิ่ม `--apply` เพื่อใช้แผนที่มี ID ชัดเจน ต้องตรวจฐานข้อมูลปลายทางก่อนเสมอ การเรียกซ้ำไม่รีเซ็ตข้อมูลร้านหรือรายการที่เพิ่มภายหลัง ไฟล์แผนต้องอยู่นอก repository

## ตรวจงาน

`npm run typecheck`, `npm test`, `npm run build` การทดสอบหลักใช้ฐานข้อมูล PGlite ชั่วคราว ไม่มีธุรกรรมบนฐานข้อมูลร้านจริง

## API

GET /api/health, GET/POST /api/store, GET /api/orders, GET /api/orders/:id, GET /api/orders/export, POST /api/upload และ GET /api/files/:id ตรวจสิทธิ์และเจ้าของข้อมูลที่ backend
