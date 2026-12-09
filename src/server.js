import { createApp } from './app.js';
import { migrate } from './migrate.js';
import { seed } from './seed.js';
import { startBackground } from './background.js';

const port = Number(process.env.PORT || 3000);

await migrate();
await seed();
startBackground();
const server = createApp().listen(port, () => console.log(`catraca ouvindo na porta ${port}`));

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => server.close(() => process.exit(0)));
}
