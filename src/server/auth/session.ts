import * as crypto from "node:crypto";
import type * as http from "node:http";
import type pg from "pg";
import type { PublicUser } from "../../shared/api.ts";
import type { SessionConfig } from "../config.ts";
import { deleteSession, findSessionUser, insertSession } from "../db/sessions.ts";
import { parseCookies, serializeCookie } from "../http/cookies.ts";
import type { CookieAttributes } from "../http/cookies.ts";
import type { Session } from "node:inspector";

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

function hashToken(token: string): Buffer {
    return crypto.createHash("sha256").update(token, "utf8").digest();
}

function attributes(cfg: SessionConfig, maxAge: number): CookieAttributes {
    return {
        path: "/", 
        maxAge, 
        httpOnly: true,  
        secure: cfg.cookieSecure,
        sameSite: "Lax",
    }
}

export function readToken(req: http.IncomingMessage, cfg: SessionConfig): string | null {
    const token = parseCookies(req.headers.cookie).get(cfg.cookieName);

    return token !== undefined && TOKEN.test(token) ? token : null;
}

export async function createSession(pool: pg.Pool, userId: string): Promise<string> {
    const token = crypto.randomBytes(32).toString("base64url");
    await insertSession(pool, hashToken(token), userId, SESSION_TTL_SECONDS);

    return token;
}

export async function currentUser(pool: pg.Pool, req: http.IncomingMessage, cfg: SessionConfig): Promise<PublicUser | null> {
    const token = readToken(req, cfg);

    return token === null ? null : findSessionUser(pool, hashToken(token));
}

export async function destroySession(pool: pg.Pool, token: string): Promise<void> {
    await deleteSession(pool, hashToken(token));
}

export function sessionCookie(cfg: SessionConfig, token: string): string {
    return serializeCookie(cfg.cookieName, token, attributes(cfg, SESSION_TTL_SECONDS));
}

export function clearSessionCookie(cfg: SessionConfig): string {
    return serializeCookie(cfg.cookieName, "", attributes(cfg, 0));
}