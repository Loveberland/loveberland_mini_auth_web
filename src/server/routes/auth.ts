import type * as http from "node:http";
import type pg from "pg";
import type { LoginResponse, MeResponse, RegisterResponse } from "../../shared/api.ts";
import { parseLoginRequest, parseRegisterRequest } from "../../shared/validation.ts";
import type { SessionConfig } from "../config.ts";
import { hashPassword, needsRehash, verifyDummy, verifyPassword } from "../auth/password.ts";
import { clearedSessionCookie, createSession, currentUser, destroySession, readToken, sessionCookie }
	from "../auth/session.ts";
import { findUserByUsername, insertUser, updatePasswordHash } from "../db/users.ts";
import { readJson } from "../http/body.ts";
import { HttpError } from "../http/errors.ts";
import { clientIp, RateLimiter } from "../http/rate-limit.ts";
import type { Handler, Router } from "../http/router.ts";
import { sendJson, sendNoContent } from "../http/response.ts";

type Limits = {
	readonly loginPerIp: RateLimiter;
	readonly loginPerUser: RateLimiter;
	readonly registerPerIp: RateLimiter;
};

function enforce(limiter: RateLimiter, key: string): void
{
	const result = limiter.hit(key);
	if (!result.allowed) {
		throw new HttpError(429, "rate_limited", "too many attempts, try again later",
			{ headers: { "Retry-After": String(result.retryAfterSeconds) } });
	}
}

function postRegister(pool: pg.Pool, limits: Limits): Handler
{
	return async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
		// [STAGE 6] ADDED: per-IP limit, before reading the body.
		enforce(limits.registerPerIp, clientIp(req));
		const parsed = parseRegisterRequest(await readJson(req));
		if (!parsed.ok) {
			throw new HttpError(400, "validation_failed", "some fields are invalid", { fields: parsed.errors });
		}
		const { username, password } = parsed.value;

		const passwordHash = await hashPassword(password);
		const result = await insertUser(pool, username, passwordHash);
		if (!result.ok) {
			throw new HttpError(409, "username_taken", "that username is already taken",
				{ fields: { username: "is already taken" } });
		}

		const body: RegisterResponse = { user: result.user };
		sendJson(res, 201, body);
	};
}

function postLogin(pool: pg.Pool, cfg: SessionConfig, limits: Limits): Handler
{
	return async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
		enforce(limits.loginPerIp, clientIp(req));
		const parsed = parseLoginRequest(await readJson(req));
		if (!parsed.ok) {
			throw new HttpError(400, "validation_failed", "some fields are invalid", { fields: parsed.errors });
		}
		const { username, password } = parsed.value;
		const userKey = username.toLowerCase();
		enforce(limits.loginPerUser, userKey);

		const user = await findUserByUsername(pool, username);
		const ok = user === null
			? await verifyDummy(password)
			: await verifyPassword(password, user.passwordHash);
		if (!ok || user === null) {
			throw new HttpError(401, "invalid_credentials", "wrong username or password");
		}
		limits.loginPerUser.reset(userKey);

		if (needsRehash(user.passwordHash)) {
			await updatePasswordHash(pool, user.id, await hashPassword(password));
		}

		const previous = readToken(req, cfg);
		if (previous !== null) {
			await destroySession(pool, previous);
		}
		const token = await createSession(pool, user.id);

		const body: LoginResponse = { user: { id: user.id, username: user.username } };
		sendJson(res, 200, body, { "Set-Cookie": sessionCookie(cfg, token) });
	};
}

function postLogout(pool: pg.Pool, cfg: SessionConfig): Handler
{
	return async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
		const token = readToken(req, cfg);
		if (token !== null) {
			await destroySession(pool, token);
		}
		sendNoContent(res, { "Set-Cookie": clearedSessionCookie(cfg) });
	};
}

function getMe(pool: pg.Pool, cfg: SessionConfig): Handler
{
	return async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
		const user = await currentUser(pool, req, cfg);
		if (user === null) {
			throw new HttpError(401, "unauthenticated", "not logged in");
		}
		const body: MeResponse = { user };
		sendJson(res, 200, body);
	};
}

export function register(router: Router, pool: pg.Pool, cfg: SessionConfig): void
{
	const limits: Limits = {
		loginPerIp: new RateLimiter(10, 60, 10_000),
		loginPerUser: new RateLimiter(5, 15 * 60, 10_000),
		registerPerIp: new RateLimiter(5, 60 * 60, 10_000),
	};
	router.add("POST", "/api/register", postRegister(pool, limits));
	router.add("POST", "/api/login", postLogin(pool, cfg, limits));
	router.add("POST", "/api/logout", postLogout(pool, cfg));
	router.add("GET", "/api/me", getMe(pool, cfg));
}