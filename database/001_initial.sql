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
