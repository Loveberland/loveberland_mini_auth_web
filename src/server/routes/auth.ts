import type * as http from "node:http";
import type pg from "pg";
import type { FieldErrors, LoginResponse, MeResponse, RegisterResponse } from "../../shared/api.ts";
import { err, ok } from "../../shared/result.ts";
import type { Result } from "../../shared/result.ts";
import { parseLoginRequest, parseRegisterRequest } from "../../shared/validation.ts";
import { hashPassword, needRehash, verifyDummy, verifyPassword } from "../auth/password.ts";
import { clearSessionCookie, createSession, currentUser, destroySession, readToken, sessionCookie } from "../auth/session.ts";
import type { SessionConfig } from "../config.ts";
import { findUserByUsername, insertUser, updatePasswordHash } from "../db/user.ts";
import type { UserRecord } from "../db/user.ts";
import { readJson } from "../http/body.ts";
import { httpError, internalError } from "../http/errors.ts";
import type { HttpError } from "../http/errors.ts";
import { clientIp, RateLimiter } from "../http/rate-limit.ts";
import { json, noContent } from "../http/response.ts";
import type { Handler, Router } from "../http/router.ts";

type Limits = {
	readonly loginPerIp: RateLimiter;
	readonly loginPerUser: RateLimiter;
	readonly registerPerIp: RateLimiter;
};

function enforce(limiter: RateLimiter, key: string): Result<void, HttpError> {
	const result = limiter.hit(key);
	if (!result.allowed) {
		return err(httpError(429, "rate_limited", "too many attempts, try again later",
			{ headers: { "Retry-After": String(result.retryAfterSeconds) } }));
	}

	return ok(undefined);
}

function invalidFields(fields: FieldErrors): HttpError {
	return httpError(400, "validation_failed", "some fields are invalid", { fields });
}

function invalidCredentials(): HttpError {
	return httpError(401, "invalid_credentials", "wrong username or password");
}

function postRegister(pool: pg.Pool, limits: Limits): Handler {
	return async (req) => {
		const allowed = enforce(limits.registerPerIp, clientIp(req));
		if (!allowed.ok) {
			return allowed;
		}
		const input = await readJson(req);
		if (!input.ok) {
			return input;
		}
		const parsed = parseRegisterRequest(input.value);
		if (!parsed.ok) {
			return err(invalidFields(parsed.error));
		}
		const { username, password } = parsed.value;

		const passwordHash = await hashPassword(password);
		if (!passwordHash.ok) {
			return err(internalError(passwordHash.error));
		}
		const user = await insertUser(pool, username, passwordHash.value);
		if (!user.ok) {
			return err(internalError(user.error));
		}
		if (user.value === null) {
			return err(httpError(409, "username_taken", "that username is already taken",
				{ fields: { username: "is already taken" } }));
		}

		const body: RegisterResponse = { user: user.value };
		return ok(json(201, body));
	};
}

async function authenticate(pool: pg.Pool, username: string, password: string): Promise<Result<UserRecord, HttpError>> {
	const found = await findUserByUsername(pool, username);
	if (!found.ok) {
		return err(internalError(found.error));
	}
	const user = found.value;
	if (user === null) {
		await verifyDummy(password);
		return err(invalidCredentials());
	}
	const verified = await verifyPassword(password, user.passwordHash);
	if (!verified.ok) {
		return err(internalError(verified.error));
	}
	if (!verified.value) {
		return err(invalidCredentials());
	}

	if (needRehash(user.passwordHash)) {
		const passwordHash = await hashPassword(password);
		if (!passwordHash.ok) {
			return err(internalError(passwordHash.error));
		}
		const updated = await updatePasswordHash(pool, user.id, passwordHash.value);
		if (!updated.ok) {
			return err(internalError(updated.error));
		}
	}

	return ok(user);
}

async function startSession(pool: pg.Pool, cfg: SessionConfig, req: http.IncomingMessage, userId: string): Promise<Result<string, HttpError>> {
	const previous = readToken(req, cfg);
	if (previous !== null) {
		const destroyed = await destroySession(pool, previous);
		if (!destroyed.ok) {
			return err(internalError(destroyed.error));
		}
	}
	const token = await createSession(pool, userId);
	if (!token.ok) {
		return err(internalError(token.error));
	}

	return ok(sessionCookie(cfg, token.value));
}

function postLogin(pool: pg.Pool, cfg: SessionConfig, limits: Limits): Handler {
	return async (req) => {
		const ipAllowed = enforce(limits.loginPerIp, clientIp(req));
		if (!ipAllowed.ok) {
			return ipAllowed;
		}
		const input = await readJson(req);
		if (!input.ok) {
			return input;
		}
		const parsed = parseLoginRequest(input.value);
		if (!parsed.ok) {
			return err(invalidFields(parsed.error));
		}
		const { username, password } = parsed.value;
		const userKey = username.toLowerCase();
		const userAllowed = enforce(limits.loginPerUser, userKey);
		if (!userAllowed.ok) {
			return userAllowed;
		}

		const user = await authenticate(pool, username, password);
		if (!user.ok) {
			return user;
		}
		limits.loginPerUser.reset(userKey);

		const cookie = await startSession(pool, cfg, req, user.value.id);
		if (!cookie.ok) {
			return cookie;
		}

		const body: LoginResponse = { user: { id: user.value.id, username: user.value.username } };
		return ok(json(200, body, { "Set-Cookie": cookie.value }));
	};
}

function postLogout(pool: pg.Pool, cfg: SessionConfig): Handler {
	return async (req) => {
		const token = readToken(req, cfg);
		if (token !== null) {
			const destroyed = await destroySession(pool, token);
			if (!destroyed.ok) {
				return err(internalError(destroyed.error));
			}
		}

		return ok(noContent({ "Set-Cookie": clearSessionCookie(cfg) }));
	};
}

function getMe(pool: pg.Pool, cfg: SessionConfig): Handler {
	return async (req) => {
		const user = await currentUser(pool, req, cfg);
		if (!user.ok) {
			return err(internalError(user.error));
		}
		if (user.value === null) {
			return err(httpError(401, "unauthenticated", "not logged in"));
		}

		const body: MeResponse = { user: user.value };
		return ok(json(200, body));
	};
}

export function register(router: Router, pool: pg.Pool, cfg: SessionConfig): void {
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