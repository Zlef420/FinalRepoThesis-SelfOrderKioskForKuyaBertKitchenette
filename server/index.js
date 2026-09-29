import { networkInterfaces } from "node:os";
import { createApp, hasBuiltSite } from "./app.js";

const version = Number(process.versions.node.split(".")[0]);
if (version < 24) throw new Error("This kiosk requires Node.js 24 or newer.");
const host = process.env.HOST || "0.0.0.0";
const port = Number(process.env.PORT || 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("PORT must be a number between 1 and 65535.");
const app = createApp();
app.server.on("error", (error) => {
  console.error(`The kiosk could not start: ${error.message}`);
  app.close().finally(() => {
    process.exitCode = 1;
  });
});
app.server.listen(port, host, async () => {
  console.log(`Kiosk: http://localhost:${port}`);
  if (host === "0.0.0.0" || host === "::") {
    for (const interfaces of Object.values(networkInterfaces())) {
      for (const entry of interfaces || []) {
        if (entry.family === "IPv4" && !entry.internal)
          console.log(`LAN: http://${entry.address}:${port}`);
      }
    }
  }
  console.log(`Database: ${app.dataDir}`);
  if (!(await hasBuiltSite()))
    console.log(
      "Build the website with npm run build, or open the development URL from npm run dev.",
    );
});

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  console.log("Stopping kiosk and saving the database…");
  const timeout = setTimeout(() => {
    app.server.closeAllConnections();
  }, 10_000);
  timeout.unref();
  try {
    await app.close();
  } catch (error) {
    console.error("The kiosk could not shut down cleanly:", error);
    process.exitCode = 1;
  } finally {
    clearTimeout(timeout);
  }
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
