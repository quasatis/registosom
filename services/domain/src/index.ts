import { buildApp } from "./app.js";
import { backfillCoverageIntervals } from "./coverage-store.js";
import { migrate } from "./db.js";
import { syncDirectory } from "./directory.js";
import { ensureBucket } from "./storage.js";

async function waitReady(): Promise<void> {
  for (;;) {
    try {
      await migrate();
      await backfillCoverageIntervals();
      await ensureBucket();
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : "desconhecido";
      console.warn(`À espera de MySQL ou MinIO: ${message}`);
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
}

await waitReady();
for (;;) {
  try {
    await syncDirectory();
    break;
  } catch (error) {
    const message = error instanceof Error ? error.message : "desconhecido";
    console.warn(`À espera do Strapi: ${message}`);
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}
const app = await buildApp();
const port = Number(process.env.PORT ?? 4000);
await app.listen({ port, host: "0.0.0.0" });

async function sync(): Promise<void> {
  try {
    await syncDirectory();
  } catch (error) {
    app.log.warn({ err: error }, "sincronização do repertório adiada");
  }
}

await sync();
setInterval(() => {
  void sync();
}, 10000);
