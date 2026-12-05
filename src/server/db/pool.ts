import pg from "pg";
import { attempt, ok } from "../../shared/result.ts";
import type { Result } from "../../shared/result.ts";
import type { DbConfig } from "../config.ts";

export function createPool(db: DbConfig): pg.Pool {
	const pool = new pg.Pool({
		host: db.host,
		port: db.port,
		user: db.user,
		password: db.password,
		database: db.database,
		application_name: "loveberland_mini_auth_web",
		max: 10,
		idleTimeoutMillis: 10_000,
		connectionTimeoutMillis: 2_000,
		statement_timeout: 5_000,
		query_timeout: 6_000,
	});

	pool.on("error", (cause) => {
		console.error("db pool: idle client error:", cause.message);
	});

	return pool;
}

export async function ping(pool: pg.Pool): Promise<Result<void, unknown>> {
	const result = await attempt(() => pool.query("SELECT 1"));

	return result.ok ? ok(undefined) : result;
}