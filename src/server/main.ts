import * as http from "node:http";
import { config } from "./config.ts";
import { createPool, ping } from "./db/pool.ts";
import { Router } from "./http/router.ts";
import { register as registerHealth } from "./routes/health.ts";
import { register as registerAuth } from "./routes/auth.ts";
import { deleteExpiredSessions } from "./db/sessions.ts";

const pool = createPool(config.db);
const target = `${config.db.user}@${config.db.host}:${config.db.port}/${config.db.database}`;

try {
    await ping(pool);
} catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.error(`cannot reach postgres as ${target}: ${reason}`);
    await pool.end();
    process.exit(1);
}
console.log(`connected to Postgres as ${target}`);

const router = new Router();
registerHealth(router, pool);

const server = http.createServer({
    headersTimeout: 10_000,
    requestTimeout: 30_000,
    keepAliveTimeout: 5_000,
    connectionsCheckingInterval: 1_000,
}, (req, res) => {
    void router.handle(req, res);
});

server.on("error", (err) => {
    console.error("server error:", err.message);
    process.exit(1);
});

server.listen(config.httpPort, config.httpHost, () => {
    const address = server.address();
    if (address !== null && typeof address === "object") {
        console.log(`listening on ${address.family} ${address.address} port ${address.port}`);
    }
});

registerAuth(router, pool, config.session);

setInterval(() => {
    deleteExpiredSessions(pool).then((n) => {
        if (n > 0) {
            console.log(`sessions: removed ${n} expired`)
        }
    }, (err: unknown) => {
        console.error("session: cleanup failed:", err instanceof Error ? err.message : String(err));
    });
}, 60 * 60 * 1000).unref();