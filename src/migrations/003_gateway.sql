-- Fila durável do gateway simulado: o "sistema externo" guarda a decisão e o momento da resposta.
CREATE TABLE gateway_jobs (
  ticket_id     text PRIMARY KEY REFERENCES tickets(id),
  approved      boolean NOT NULL,
  due_at        timestamptz NOT NULL,
  processed_at  timestamptz
);
CREATE INDEX gateway_jobs_due_idx ON gateway_jobs (due_at) WHERE processed_at IS NULL;
