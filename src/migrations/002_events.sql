CREATE TABLE events (
  id            text PRIMARY KEY,
  organizer_id  text NOT NULL REFERENCES users(id),
  name          text NOT NULL,
  starts_at     timestamptz NOT NULL,
  venue         text NOT NULL,
  capacity      integer NOT NULL CHECK (capacity >= 1),
  price_cents   integer NOT NULL CHECK (price_cents > 0),
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  published_at  timestamptz,
  cancelled_at  timestamptz
);
CREATE INDEX events_organizer_idx ON events (organizer_id);
CREATE INDEX events_status_idx ON events (status);

-- Ingressos (inventário de vagas). Preenchida pela compra (F03).
CREATE TABLE tickets (
  id           text PRIMARY KEY,
  event_id     text NOT NULL REFERENCES events(id),
  code         text NOT NULL UNIQUE,
  status       text NOT NULL CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  checked_in   boolean NOT NULL DEFAULT false,
  price_cents  integer NOT NULL CHECK (price_cents > 0),  -- preço vigente no momento da compra
  channel      text NOT NULL CHECK (channel IN ('web', 'partner')),
  user_id      text REFERENCES users(id),
  buyer_email  text,
  card_last4   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tickets_event_status_idx ON tickets (event_id, status);
CREATE INDEX tickets_user_idx ON tickets (user_id);
