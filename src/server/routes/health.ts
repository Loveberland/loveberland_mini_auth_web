import type * as http from "node:http";
import type pg from "pg";
import type { HealthResponse } from "../../shared/api.ts";
import { checkDb } from "../db/pool.ts";
import type { Handler, Router } from "../http/router.ts";
import { sendJson } from "../http/response.ts";

function health(pool: pg.Pool): Handler
{
	return async (_req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
		const up = await checkDb(pool);
		const body: HealthResponse = up
			? { status: "ok", db: "up" }
			: { status: "unavailable", db: "down" };
		sendJson(res, up ? 200 : 503, body);
	};
}

export function register(router: Router, pool: pg.Pool): void
{
	router.add("GET", "/api/health", health(pool));
}