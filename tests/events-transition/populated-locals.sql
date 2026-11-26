-- Empty synthetic predecessor only. The historical bootstrap keeps this table with CREATE IF NOT EXISTS.
DO $fixture$ BEGIN
  IF current_setting('cluster_name') <> 'events_transition_046bb7c519' OR current_database() <> 'ev15_pre'
     OR host(inet_server_addr()) IS DISTINCT FROM '127.0.0.1' OR to_regclass('public.locals') IS NOT NULL THEN
    RAISE EXCEPTION 'Expected the empty loopback fixture';
  END IF;
END;$fixture$;

CREATE TABLE public.locals (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  name text NOT NULL,
  slug text CONSTRAINT locals_slug_key UNIQUE,
  description text,
  address text,
  phone text,
  whatsapp text,
  email text,
  ticket_price numeric(10,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  type text NOT NULL DEFAULT 'bar' CONSTRAINT locals_type_check CHECK (type IN ('bar','club')),
  panel_handle text NOT NULL,
  location text,
  hours jsonb DEFAULT '[]'::jsonb,
  additional_info jsonb DEFAULT '[]'::jsonb,
  gallery jsonb DEFAULT '[]'::jsonb,
  attributes jsonb DEFAULT '[]'::jsonb,
  min_age smallint,
  city text,
  latitude double precision,
  longitude double precision,
  opening_hours jsonb,
  CONSTRAINT locals_latitude_range_check CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
  CONSTRAINT locals_longitude_range_check CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180)),
  CONSTRAINT locals_min_age_range CHECK (min_age IS NULL OR (min_age >= 0 AND min_age <= 99)),
  CONSTRAINT locals_opening_hours_is_object_check CHECK (opening_hours IS NULL OR jsonb_typeof(opening_hours) = 'object')
);
CREATE UNIQUE INDEX locals_panel_handle_unique ON public.locals (panel_handle) WHERE panel_handle IS NOT NULL;
