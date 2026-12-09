// F04 — API de parceiros. Contrato fixo em docs/features/F04-api-parceiros/spec.md.
import express from 'express';

export function register(app) {
  const router = express.Router();
  router.use((req, res) => res.status(404).json({ error: 'not_found' }));
  app.use('/api/partner', router);
}
