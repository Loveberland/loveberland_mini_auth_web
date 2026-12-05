import * as crypto from "node:crypto";
import type * as http from "node:http";
import type pg from "pg";
import type { PublicUser } from "../../shared/api.ts";
import { ok } from "../../shared/result.ts";
import type { Result } from "../../shared/result.ts";
import type { SessionConfig } from "../config.ts";
import { deleteSession, findSessionUser, insertSession } from "../db/sessions.ts";
import { readCookie, serializeCookie } from "../http/cookies.ts";

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

function hashToken(token: string): Buffer {
	return crypto.createHash("sha256").update(token, "utf8").digest();
}

export function readToken(req: http.IncomingMessage, cfg: SessionConfig): string | null {
	const token = readCookie(req.headers.cookie, cfg.cookieName);

	return token !== null && TOKEN.test(token) ? token : null;
}

export async function createSession(pool: pg.Pool, userId: string): Promise<Result<string, unknown>> {
	const token = crypto.randomBytes(32).toString("base64url");
	const inserted = await insertSession(pool, hashToken(token), userId, SESSION_TTL_SECONDS);
	if (!inserted.ok) {
		return inserted;
	}

	return ok(token);
}

export async function currentUser(pool: pg.Pool, req: http.IncomingMessage, cfg: SessionConfig): Promise<Result<PublicUser | null, unknown>> {
	const token = readToken(req, cfg);
	if (token === null) {
		return ok(null);
	}

	return findSessionUser(pool, hashToken(token));
}

export function destroySession(pool: pg.Pool, token: string): Promise<Result<void, unknown>> {
	return deleteSession(pool, hashToken(token));
}

export function sessionCookie(cfg: SessionConfig, token: string): string {
	return serializeCookie(cfg.cookieName, token, SESSION_TTL_SECONDS, cfg.cookieSecure);
}

export function clearSessionCookie(cfg: SessionConfig): string {
	return serializeCookie(cfg.cookieName, "", 0, cfg.cookieSecure);
}