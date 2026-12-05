import type pg from "pg";
import type { PublicUser } from "../../shared/api.ts";
import { attempt, ok } from "../../shared/result.ts";
import type { Result } from "../../shared/result.ts";

export type UserRecord = {
	readonly id: string;
	readonly username: string;
	readonly passwordHash: string;
};

export async function insertUser(pool: pg.Pool, username: string, passwordHash: string): Promise<Result<PublicUser | null, unknown>> {
	const result = await attempt(() => pool.query<{ id: string; username: string }>(
		`INSERT INTO users (username, password_hash) VALUES ($1, $2)
		ON CONFLICT ((lower(username))) DO NOTHING
		RETURNING id, username`,
		[username, passwordHash],
	));
	if (!result.ok) {
		return result;
	}
	const row = result.value.rows[0];

	return ok(row === undefined ? null : { id: row.id, username: row.username });
}

export async function findUserByUsername(pool: pg.Pool, username: string): Promise<Result<UserRecord | null, unknown>> {
	const result = await attempt(() => pool.query<{ id: string; username: string; password_hash: string }>(
		"SELECT id, username, password_hash FROM users WHERE lower(username) = lower($1)",
		[username],
	));
	if (!result.ok) {
		return result;
	}
	const row = result.value.rows[0];

	return ok(row === undefined ? null : { id: row.id, username: row.username, passwordHash: row.password_hash });
}

export async function updatePasswordHash(pool: pg.Pool, userId: string, passwordHash: string): Promise<Result<void, unknown>> {
	const result = await attempt(() => pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [passwordHash, userId]));

	return result.ok ? ok(undefined) : result;
}