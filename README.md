# Ray Atelier Backend

API ระบบซื้อขายปลากระเบน Ray Atelier ใช้ Next.js Route Handlers, TypeScript และ PostgreSQL แยกจากหน้าเว็บ

## รันด้วย Docker

มี Dockerfile สำหรับ API แบบ Next.js standalone และ target `tools` สำหรับ migration/เตรียมข้อมูล ใช้ร่วมกับ `compose.yaml` ใน repo Frontend ที่วางอยู่ข้างกัน จากโฟลเดอร์ Frontend เรียก `./scripts/start-docker.ps1` แล้วเปิด `http://127.0.0.1:3100` ฐานข้อมูล PostgreSQL ของ Docker แยกจากฐานข้อมูลออนไลน์เดิม ดูขั้นตอนใน `ray-atelier-frontend/DOCKER.md`

API Production: https://ray-atelier-backend.vercel.app

หน้าเว็บ Production: https://ray-atelier-lake.vercel.app

Repository คู่กัน: https://github.com/skzx1/ray-atelier-frontend

## เริ่มแบบ local demo

ใช้ Node.js 22 ขึ้นไป ไม่จำเป็นต้องมี PostgreSQL สำหรับโหมดนี้:

```sh
npm ci
npm run demo
```

Backend เปิดที่ http://127.0.0.1:4000 และอนุญาตคำขอเปลี่ยนข้อมูลจาก `APP_URL` ซึ่งเริ่มต้นเป็น http://127.0.0.1:3000 เปิด frontend แยกด้วย `BACKEND_URL=http://127.0.0.1:4000`

บัญชีลูกค้า local คือ `demo` / `RayDemo2026!` รหัสคนขายที่สุ่มสร้างให้อยู่ใน `.local-data/demo-seller-access.txt` อย่า commit ไฟล์นี้ สามารถกำหนด `SELLER_PASSWORD` ก่อนเตรียม demo ใหม่ได้

รัน `npm run demo:public` แทนเพื่อเตรียมร้านสาธิตที่มีรูปและบัญชีทดลองสาธารณะ โดยใช้ฐานข้อมูล local อีกชุดใน `.local-data/public-demo-db` ทั้งสองโหมดใช้พอร์ต 4000 ให้เปิดครั้งละโหมด และห้ามใช้ข้อมูลส่วนตัวหรือโอนเงินจริง

## เชื่อม PostgreSQL

คัดลอก `.env.example` เป็น `.env.local` ใส่ `DATABASE_URL` ของตนเอง และตั้ง `APP_URL` เป็น origin ของ frontend จากนั้นรัน:

```sh
npm run db:migrate
npm run db:seed
npm run db:seller
npm run dev
```

คำสั่ง migrate/seed/seller เปลี่ยนฐานข้อมูลที่ระบุใน `DATABASE_URL` ตรวจปลายทางก่อนใช้ ข้อมูลจริง รูปแนบและ session อยู่ใน PostgreSQL; repository มีเฉพาะ schema กับ fixture สาธิต ไม่มี database dump

## API

- `GET /api/health` ตรวจฐานข้อมูล
- `GET /api/store` อ่านข้อมูลร้านตามสิทธิ์ผู้ใช้
- `POST /api/store` การเข้าสู่ระบบและคำสั่งซื้อ/คลังปลา/จัดส่ง/แจ้งเตือน
- `POST /api/upload` แนบภาพตามสิทธิ์และประเภท
- `GET /api/files/:id` อ่านรูปสาธารณะหรือหลักฐานที่ผ่านการตรวจสิทธิ์
- `GET /api/orders` รายการคำสั่งซื้อแบบแบ่งหน้า
- `GET /api/orders/:id` รายละเอียดคำสั่งซื้อ
- `GET /api/orders/export` CSV สำหรับคนขาย

การเปลี่ยนข้อมูลตรวจ `Origin` ตรง `APP_URL` และ header `X-Ray-Request: 1` หน้าเว็บเรียกผ่าน proxy `/api` ของ frontend เพื่อให้ session cookie อยู่บนโดเมน frontend

## ตรวจโค้ด

```sh
npm test
npm run typecheck
npm run build
```

Unit/integration tests ใช้ PGlite แบบ in-memory และไม่แตะฐานข้อมูล production ชุดทดสอบแข่งจองปลาบน PostgreSQL จริงจะข้ามโดยปริยาย ต้องตั้ง `TEST_POSTGRES=1` หรือ `TEST_NEON=1` พร้อมฐานข้อมูลสำหรับทดสอบเองจึงจะรัน โดยแยก schema ชั่วคราวและล้างเฉพาะ schema นั้นหลังทดสอบ

## Deploy

สร้าง backend project แยก กำหนด `DATABASE_URL` และ `APP_URL=https://your-frontend.example` ที่ผู้ให้บริการ ตั้ง frontend ให้ proxy มาที่ origin ของ backend ผ่าน `BACKEND_URL` ใช้ HTTPS ใน production ไม่เปิด local demo ใน production และไม่วางคีย์ใน `NEXT_PUBLIC_*`

โปรเจกต์ Vercel ปัจจุบันคือ `big-d2/ray-atelier-backend` ใช้ฐานข้อมูลร้านเดิม ตั้ง `DATABASE_URL` เป็น Sensitive และ `APP_URL=https://ray-atelier-lake.vercel.app` ส่วน `.vercelignore` กรองข้อมูล local, env, dependencies และผลทดสอบออกจากไฟล์ deploy

การ Deploy ปัจจุบันเลือก Container runtime เพื่อ Build และรัน Dockerfile บน Vercel โดยตรง ดูค่า port และขั้นตอนตรวจสอบก่อนสลับโดเมนใน [DEPLOY-VERCEL.md](DEPLOY-VERCEL.md)

## โครงสร้าง

- `src/app/api/` API endpoints
- `src/lib/` ธุรกรรมซื้อขาย การตรวจสิทธิ์ session และการเชื่อมฐานข้อมูล
- `database/` schema migration
- `scripts/` คำสั่ง setup ฐานข้อมูลและ local demo
- `fixtures/` ภาพใบเสร็จจำลองที่ใช้ทดสอบ
- `tests/` ชุดทดสอบ backend

`src/lib/types.ts` และ `src/lib/demo.ts` ใช้สัญญาข้อมูลเดียวกับ frontend ต้องเปลี่ยนพร้อมกันเมื่อปรับรูปแบบ API บัญชีใน `demo.ts` เป็นบัญชีสาธิตที่ตั้งใจเปิดเผย ไม่ใช่บัญชีเจ้าของร้าน
