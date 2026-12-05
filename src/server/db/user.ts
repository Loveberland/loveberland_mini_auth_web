import pg from "pg";
import type { PublicUser } from "../../shared/api.ts";

export type InsertUserResult =
    | { ok: true; user: PublicUser }
    | { ok: false; reason: "username_taken" };

export type UserRecord = {
    id: string,
    username: string,
    passwordHash: string;
};

export async function insertUser(pool: pg.Pool, username: string, passwordHash: string): Promise<InsertUserResult> {
    try {
        const result = await pool.query<{ id: string; username: string}>(
            "INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id, username",
            [username, passwordHash],
        );
        const row = result.rows[0];
        if (row === undefined) {
            throw new Error("INSERT ... RETURNING returned no row");
        }

        return { ok: true, user: { id: row.id, username: row.username } };
    } catch (err) {
        if (err instanceof pg.DatabaseError && err.code === "23505" && err.constraint === "users_username_lower_key") {
            return { ok: false, reason: "username_taken" };
        }

        throw err;
    }
}

export async function findUserByUsername(pool: pg.Pool, username: string): Promise<UserRecord | null> {
    const result = await pool.query<{ id: string; username: string; password_hash: string }>(
        "SELECT id, username, password_hash FROM users WHERE lower(username) = lower($1)",
        [username],
    );
    const row = result.rows[0];
    if (row === undefined) {
        return null;
    }
    
    return { id: row.id, username: row.username, passwordHash: row.password_hash };
}

export async function updatePasswordHash(pool: pg.Pool, userId: string, passwordHash: string): Promise<void> {
    await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [passwordHash, userId]);
}