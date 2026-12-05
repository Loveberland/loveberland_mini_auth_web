import type pg from "pg";
import type { HealthResponse } from "../../shared/api.ts";
import { ok } from "../../shared/result.ts";
import { ping } from "../db/pool.ts";
import { json } from "../http/response.ts";
import type { Handler, Router } from "../http/router.ts";

function health(pool: pg.Pool): Handler {
	return async () => {
		const db = await ping(pool);
		const body: HealthResponse = db.ok
			? { status: "ok", db: "up" }
			: { status: "unavailable", db: "down" };

		return ok(json(db.ok ? 200 : 503, body));
	};
}

export function register(router: Router, pool: pg.Pool): void {
	router.add("GET", "/api/health", health(pool));
}