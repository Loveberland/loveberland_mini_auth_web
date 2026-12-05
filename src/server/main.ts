import * as http from "node:http";
import { attempt } from "../shared/result.ts";
import { loadConfig } from "./config.ts";
import { createPool, ping } from "./db/pool.ts";
import { deleteExpiredSessions } from "./db/sessions.ts";
import { messageOf } from "./http/errors.ts";
import { Router } from "./http/router.ts";
import { serveStatic } from "./http/static.ts";
import { register as registerAuth } from "./routes/auth.ts";
import { register as registerHealth } from "./routes/health.ts";

const HOUR_MS = 60 * 60 * 1000;

function startupHint(cause: unknown): string {
	const code = (cause as { code?: unknown } | null | undefined)?.code;
	switch (code) {
	case "ECONNREFUSED":
		return "nothing is listening there. Start it with: npm run db:up";
	case "28P01":
		return "wrong password. POSTGRES_PASSWORD only applies on first boot: fix .env, or npm run db:reset (deletes data)";
	case "3D000":
		return "that database does not exist. Check PGDATABASE, or npm run db:reset (deletes data)";
	default:
		return "check that the container is healthy: docker compose ps";
	}
}

const loaded = loadConfig(process.env);
if (!loaded.ok) {
	for (const problem of loaded.error) {
		console.error(`config: ${problem}`);
	}
	console.error("hint: copy .env.example to .env and fill in every value");
	process.exit(1);
}
const config = loaded.value;

const pool = createPool(config.db);
const target = `${config.db.user}@${config.db.host}:${config.db.port}/${config.db.database}`;

const reachable = await ping(pool);
if (!reachable.ok) {
	console.error(`cannot reach Postgres as ${target}: ${messageOf(reachable.error)}`);
	console.error(`hint: ${startupHint(reachable.error)}`);
	await attempt(() => pool.end());
	process.exit(1);
}
console.log(`connected to Postgres as ${target}`);

const router = new Router(config.allowedOrigins);
registerHealth(router, pool);
registerAuth(router, pool, config.session);

async function cleanExpiredSessions(): Promise<void> {
	const removed = await deleteExpiredSessions(pool);
	if (!removed.ok) {
		console.error(`sessions: cleanup failed: ${messageOf(removed.error)}`);
		return;
	}
	if (removed.value > 0) {
		console.log(`sessions: removed ${removed.value} expired`);
	}
}

const cleanup = setInterval(() => void cleanExpiredSessions(), HOUR_MS);
cleanup.unref();

function logAccess(req: http.IncomingMessage, res: http.ServerResponse, pathname: string, started: number): void {
	const ms = (performance.now() - started).toFixed(1);
	console.log(`${req.method} ${pathname} ${res.statusCode} ${ms}ms`);
}

function dispatch(req: http.IncomingMessage, res: http.ServerResponse): void {
	const started = performance.now();
	const pathname = URL.parse(req.url ?? "/", "http://placeholder")?.pathname ?? "(unparseable)";
	res.on("finish", () => logAccess(req, res, pathname, started));

	if (pathname === "/api" || pathname.startsWith("/api/")) {
		void router.handle(req, res);
		return;
	}
	void serveStatic(req, res);
}

const server = http.createServer({
	headersTimeout: 10_000,
	requestTimeout: 30_000,
	keepAliveTimeout: 5_000,
	connectionsCheckingInterval: 1_000,
}, dispatch);

server.on("error", (cause) => {
	console.error("server error:", cause.message);
	process.exit(1);
});

async function closePool(): Promise<void> {
	const closed = await attempt(() => pool.end());
	if (!closed.ok) {
		console.error(`shutdown: pool.end failed: ${messageOf(closed.error)}`);
		process.exit(1);
	}
	console.log("shutdown: clean");
	process.exit(0);
}

let stopping = false;

function shutdown(signal: NodeJS.Signals): void {
	if (stopping) {
		console.error(`${signal} again: forcing exit`);
		process.exit(1);
	}
	stopping = true;
	console.log(`${signal}: shutting down, waiting for in-flight requests`);
	clearInterval(cleanup);

	const deadline = setTimeout(() => {
		console.error("shutdown: 10 s deadline reached, dropping remaining connections");
		server.closeAllConnections();
		process.exit(1);
	}, 10_000);
	deadline.unref();

	server.close(() => void closePool());
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

server.listen(config.httpPort, config.httpHost, () => {
	const address = server.address();
	if (address !== null && typeof address === "object") {
		console.log(`listening on ${address.family} ${address.address} port ${address.port}`);
	}
});