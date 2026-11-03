CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE users (
 user_id serial PRIMARY KEY, username text NOT NULL UNIQUE CHECK(length(username) BETWEEN 3 AND 40),
 password_hash text NOT NULL, full_name text NOT NULL, phone text NOT NULL UNIQUE,
 address text NOT NULL, role text NOT NULL CHECK(role IN ('customer','seller')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE species (species_id serial PRIMARY KEY,species_name text NOT NULL UNIQUE,description text NOT NULL DEFAULT '');
CREATE TABLE stingrays (
 stingray_id serial PRIMARY KEY,species_id integer NOT NULL REFERENCES species,
 gender text NOT NULL CHECK(gender IN ('male','female','unknown')),
 size_cm numeric(7,2) NOT NULL CHECK(size_cm>0),price_satang integer NOT NULL CHECK(price_satang>0),
 status text NOT NULL DEFAULT 'available' CHECK(status IN ('available','reserved','sold','inactive')),
 health text NOT NULL DEFAULT 'healthy' CHECK(health IN ('healthy','unfit')),
 image_path text,video_path text,description text NOT NULL DEFAULT ''
);
CREATE TABLE carts (cart_id serial PRIMARY KEY,user_id integer NOT NULL UNIQUE REFERENCES users);
CREATE TABLE cart_items (cart_id integer NOT NULL REFERENCES carts ON DELETE CASCADE,stingray_id integer NOT NULL REFERENCES stingrays,PRIMARY KEY(cart_id,stingray_id));
CREATE TABLE orders (
 order_id serial PRIMARY KEY,customer_id integer NOT NULL REFERENCES users,order_date timestamptz NOT NULL DEFAULT now(),
 total_satang integer NOT NULL CHECK(total_satang>0),shipping_address text NOT NULL,
 requested_date date NOT NULL,receiving_method text NOT NULL CHECK(receiving_method IN ('pickup','self_delivery','bus')),
 order_status text NOT NULL DEFAULT 'pending_payment' CHECK(order_status IN ('pending_payment','paid','packing','ready','shipping','delivered','completed','cancelled')),
 reservation_expiry timestamptz NOT NULL
);
CREATE TABLE order_items (order_item_id serial PRIMARY KEY,order_id integer NOT NULL REFERENCES orders,stingray_id integer NOT NULL REFERENCES stingrays,price_satang integer NOT NULL CHECK(price_satang>0),UNIQUE(order_id,stingray_id));
CREATE TABLE fish_reservations (stingray_id integer PRIMARY KEY REFERENCES stingrays,order_id integer NOT NULL REFERENCES orders,expires_at timestamptz NOT NULL);
CREATE TABLE payments (
 payment_id serial PRIMARY KEY,order_id integer NOT NULL UNIQUE REFERENCES orders,amount_satang integer NOT NULL CHECK(amount_satang>0),
 evidence_path text NOT NULL,payment_date timestamptz NOT NULL DEFAULT now(),
 payment_status text NOT NULL DEFAULT 'pending' CHECK(payment_status IN ('pending','verified','failed')),
 verified_by integer REFERENCES users,verified_at timestamptz
);
CREATE TABLE deliveries (
 delivery_id serial PRIMARY KEY,order_id integer NOT NULL UNIQUE REFERENCES orders,
 delivery_method text NOT NULL CHECK(delivery_method IN ('pickup','self_delivery','bus')),
 delivery_status text NOT NULL DEFAULT 'pending' CHECK(delivery_status IN ('pending','packed','shipping','handed_to_carrier','delivered','completed')),
 scheduled_date date NOT NULL,route text,dropoff_point text,shipped_at timestamptz,received_at timestamptz,
 CHECK(delivery_method!='bus' OR (length(route)>0 AND length(dropoff_point)>0))
);
CREATE TABLE seller_schedule (schedule_date date PRIMARY KEY,is_available boolean NOT NULL DEFAULT false);
CREATE TABLE notifications (notification_id serial PRIMARY KEY,user_id integer NOT NULL REFERENCES users,order_id integer REFERENCES orders,message text NOT NULL,is_read boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE refunds (refund_id serial PRIMARY KEY,payment_id integer NOT NULL UNIQUE REFERENCES payments,amount_satang integer NOT NULL CHECK(amount_satang>0),refund_status text NOT NULL DEFAULT 'pending' CHECK(refund_status IN ('pending','completed')),evidence_path text,refunded_at timestamptz);
CREATE TABLE audit_logs (audit_id serial PRIMARY KEY,actor_id integer REFERENCES users,entity_name text NOT NULL,entity_id integer NOT NULL,action text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE sessions (token_hash text PRIMARY KEY,user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,expires_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE auth_attempts (bucket text PRIMARY KEY,count integer NOT NULL,window_start timestamptz NOT NULL DEFAULT now());
CREATE TABLE uploads (upload_id uuid PRIMARY KEY,owner_id integer NOT NULL REFERENCES users,purpose text NOT NULL CHECK(purpose IN ('fish','payment','refund')),mime_type text NOT NULL CHECK(mime_type IN ('image/png','image/jpeg','image/webp')),file_bytes bytea NOT NULL CHECK(octet_length(file_bytes)<=3000000),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE shop_settings (id integer PRIMARY KEY CHECK(id=1),settings jsonb NOT NULL);
INSERT INTO shop_settings VALUES(1,'{"shop_name":"Ray Atelier","shop_description":"เลือกปลากระเบนตัวที่ใช่ พร้อมดูแลทุกขั้นตอนจนถึงมือคุณ","bank_name":"","account_name":"","account_number":"","contact_phone":"","pickup_address":"","accepting_orders":false}');
CREATE INDEX idx_orders_customer ON orders(customer_id,order_date DESC);
CREATE INDEX idx_orders_status ON orders(order_status);
CREATE INDEX idx_stingrays_catalog ON stingrays(status,species_id);
CREATE INDEX idx_notifications_user ON notifications(user_id,is_read);
CREATE INDEX idx_reservation_order ON fish_reservations(order_id);
CREATE INDEX idx_sessions_expiry ON sessions(expires_at);
ALTER TABLE users ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE species ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE stingrays ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE uploads ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE seller_schedule ADD COLUMN IF NOT EXISTS archived_at timestamptz;
CREATE VIEW v_inventory AS SELECT species_id,status,count(*)::integer AS fish_count FROM stingrays WHERE archived_at IS NULL GROUP BY species_id,status;
