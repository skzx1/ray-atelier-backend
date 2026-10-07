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
