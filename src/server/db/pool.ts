import pg from "pg";
import type { DbConfig } from "../config.ts";

export function createPool(db: DbConfig):pg.Pool {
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

    pool.on("error", (err) => {
        console.error("db pool: idle client error: ", err.message);
    });

    return pool;
}

export async function ping(pool: pg.Pool): Promise<void> {
    await pool.query("SELECT 1");
}

export async function checkDb(pool: pg.Pool): Promise<boolean> {
    try {
        await ping(pool);
        return true;
    } catch {
        return false;
    }
}