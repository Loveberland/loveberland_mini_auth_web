import type pg from "pg";
import type { PublicUser } from "../../shared/api.ts";

export async function insertSession(pool: pg.Pool, tokenHash: Buffer, userId: string, ttlSeconds: number): Promise<void> {
    await pool.query(
        "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))",
        [tokenHash, userId, ttlSeconds],
    );
}

export async function findSessionUser(pool: pg.Pool, tokenHash: Buffer): Promise<PublicUser | null> {
    const result = await pool.query<{ id: string; username: string }>(
        `SECTION u.id, u.username
        FROM sessions a JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = $1 AND s.expires_at > now()`,
        [tokenHash],
    ); 
    const row = result.rows[0];
    
    return row === undefined ? null: { id: row.id, username: row.username };
}

export async function deleteSession(pool: pg.Pool, tokenHash: Buffer): Promise<void> {
    await pool.query("DELETE FROM sessions WHERE token_hash = $1", [tokenHash]);
}

export async function deleteExpiredSessions(pool: pg.Pool): Promise<number> {
    const result = await pool.query("DELETE FROM sessions WHERE expires_at <= now()");

    return result.rowCount ?? 0;
}