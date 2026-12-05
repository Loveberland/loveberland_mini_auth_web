import * as http from "node:http";
import { config } from "./config.ts";
import { createPool, ping } from "./db/pool.ts";
import { deleteExpiredSessions } from "./db/sessions.ts";
import { Router } from "./http/router.ts";
import { serveStatic } from "./http/static.ts";
import { register as registerAuth } from "./routes/auth.ts";
import { register as registerHealth } from "./routes/health.ts";

function startupHint(err: unknown): string
{
	const code = (err as { code?: unknown } | null)?.code;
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

const pool = createPool(config.db);
const target = `${config.db.user}@${config.db.host}:${config.db.port}/${config.db.database}`;

try {
	await ping(pool);
} catch (err) {
	const reason = err instanceof Error ? err.message : String(err);
	console.error(`cannot reach Postgres as ${target}: ${reason}`);
	console.error(`hint: ${startupHint(err)}`);
	await pool.end();
	process.exit(1);
}
console.log(`connected to Postgres as ${target}`);

const router = new Router(config.allowedOrigins);
registerHealth(router, pool);
registerAuth(router, pool, config.session);

const cleanup = setInterval(() => {
	deleteExpiredSessions(pool).then((n) => {
		if (n > 0) {
			console.log(`sessions: removed ${n} expired`);
		}
	}, (err: unknown) => {
		console.error("sessions: cleanup failed:", err instanceof Error ? err.message : String(err));
	});
}, 60 * 60 * 1000);
cleanup.unref();

function pathnameOf(req: http.IncomingMessage): string | null
{
	try {
		return new URL(req.url ?? "/", "http://placeholder").pathname;
	} catch {
		return null;
	}
}

function logAccess(req: http.IncomingMessage, res: http.ServerResponse, pathname: string, started: number): void
{
	const ms = (performance.now() - started).toFixed(1);
	console.log(`${req.method} ${pathname} ${res.statusCode} ${ms}ms`);
}

function dispatch(req: http.IncomingMessage, res: http.ServerResponse): void
{
	const started = performance.now();
	const pathname = pathnameOf(req) ?? "(unparseable)";
	res.on("finish", () => logAccess(req, res, pathname, started));

	if (pathname === "/api" || pathname.startsWith("/api/")) {
		void router.handle(req, res);
		return;
	}
	serveStatic(req, res).catch((err: unknown) => {
		if (!res.headersSent) {
			res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
			res.end("internal server error\n");
		} else {
			res.destroy();
		}
		if (!(err instanceof Error && err.message.includes("Premature close"))) {
			console.error(`static ${pathname} failed:`, err instanceof Error ? err.message : String(err));
		}
	});
}

const server = http.createServer({
	headersTimeout: 10_000,
	requestTimeout: 30_000,
	keepAliveTimeout: 5_000,
	connectionsCheckingInterval: 1_000,
}, dispatch);

server.on("error", (err) => {
	console.error("server error:", err.message);
	process.exit(1);
});

let stopping = false;
function shutdown(signal: NodeJS.Signals): void
{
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

	server.close(() => {
		pool.end().then(() => {
			console.log("shutdown: clean");
			process.exit(0);
		}, (err: unknown) => {
			console.error("shutdown: pool.end failed:", err instanceof Error ? err.message : String(err));
			process.exit(1);
		});
	});
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

server.listen(config.httpPort, config.httpHost, () => {
	const address = server.address();
	if (address !== null && typeof address === "object") {
		console.log(`listening on ${address.family} ${address.address} port ${address.port}`);
	}
});