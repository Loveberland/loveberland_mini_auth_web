import type pg from "pg";
import type { PublicUser } from "../../shared/api.ts";
import { attempt, ok } from "../../shared/result.ts";
import type { Result } from "../../shared/result.ts";

export async function insertSession(pool: pg.Pool, tokenHash: Buffer, userId: string, ttlSeconds: number): Promise<Result<void, unknown>> {
	const result = await attempt(() => pool.query(
		"INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))",
		[tokenHash, userId, ttlSeconds],
	));

	return result.ok ? ok(undefined) : result;
}

export async function findSessionUser(pool: pg.Pool, tokenHash: Buffer): Promise<Result<PublicUser | null, unknown>> {
	const result = await attempt(() => pool.query<{ id: string; username: string }>(
		`SELECT u.id, u.username
		FROM sessions s JOIN users u ON u.id = s.user_id
		WHERE s.token_hash = $1 AND s.expires_at > now()`,
		[tokenHash],
	));
	if (!result.ok) {
		return result;
	}
	const row = result.value.rows[0];

	return ok(row === undefined ? null : { id: row.id, username: row.username });
}

export async function deleteSession(pool: pg.Pool, tokenHash: Buffer): Promise<Result<void, unknown>> {
	const result = await attempt(() => pool.query("DELETE FROM sessions WHERE token_hash = $1", [tokenHash]));

	return result.ok ? ok(undefined) : result;
}

export async function deleteExpiredSessions(pool: pg.Pool): Promise<Result<number, unknown>> {
	const result = await attempt(() => pool.query("DELETE FROM sessions WHERE expires_at <= now()"));
	if (!result.ok) {
		return result;
	}

	return ok(result.value.rowCount ?? 0);
}