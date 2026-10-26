# Ray Atelier Backend

API ระบบซื้อขายปลากระเบน Ray Atelier ใช้ Next.js Route Handlers, TypeScript และ PostgreSQL แยกจากหน้าเว็บ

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

