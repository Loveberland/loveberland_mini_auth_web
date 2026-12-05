import { err, ok } from "../shared/result.ts";
import type { Result } from "../shared/result.ts";

export type DbConfig = {
	readonly host: string;
	readonly port: number;
	readonly user: string;
	readonly password: string;
	readonly database: string;
};

export type SessionConfig = {
	readonly cookieName: string;
	readonly cookieSecure: boolean;
};

export type Config = {
	readonly httpHost: string;
	readonly httpPort: number;
	readonly db: DbConfig;
	readonly session: SessionConfig;
	readonly allowedOrigins: readonly string[];
};

type Env = Readonly<Record<string, string | undefined>>;

function required(env: Env, name: string): Result<string, string> {
	const value = env[name];
	if (value === undefined || value === "") {
		return err(`${name} is not set`);
	}

	return ok(value);
}

function port(env: Env, name: string): Result<number, string> {
	const raw = required(env, name);
	if (!raw.ok) {
		return raw;
	}
	const value = Number(raw.value);
	if (!/^[0-9]{1,5}$/.test(raw.value) || value < 1 || value > 65535) {
		return err(`${name} must be a port number from 1 to 65535, got "${raw.value}"`);
	}

	return ok(value);
}

function flag(env: Env, name: string): Result<boolean, string> {
	const raw = required(env, name);
	if (!raw.ok) {
		return raw;
	}
	if (raw.value !== "true" && raw.value !== "false") {
		return err(`${name} must be "true" or "false", got "${raw.value}"`);
	}

	return ok(raw.value === "true");
}

function origins(env: Env, name: string): Result<readonly string[], string> {
	const raw = required(env, name);
	if (!raw.ok) {
		return raw;
	}
	const list = raw.value.split(",").map((entry) => entry.trim()).filter((entry) => entry !== "");
	if (list.length === 0) {
		return err(`${name} must list at least one origin`);
	}
	const invalid = list.find((entry) => URL.parse(entry)?.origin !== entry);
	if (invalid !== undefined) {
		return err(`${name} entry "${invalid}" is not an origin like http://127.0.0.1:3000`);
	}

	return ok(Object.freeze(list));
}

export function loadConfig(env: Env): Result<Config, string[]> {
	const httpHost = required(env, "HTTP_HOST");
	const httpPort = port(env, "HTTP_PORT");
	const dbHost = required(env, "PGHOST");
	const dbPort = port(env, "PGPORT");
	const dbUser = required(env, "PGUSER");
	const dbPassword = required(env, "PGPASSWORD");
	const dbName = required(env, "PGDATABASE");
	const cookieSecure = flag(env, "COOKIE_SECURE");
	const allowedOrigins = origins(env, "ALLOWED_ORIGINS");
	if (!httpHost.ok || !httpPort.ok || !dbHost.ok || !dbPort.ok || !dbUser.ok
		|| !dbPassword.ok || !dbName.ok || !cookieSecure.ok || !allowedOrigins.ok) {
		const all = [httpHost, httpPort, dbHost, dbPort, dbUser, dbPassword, dbName, cookieSecure, allowedOrigins];
		return err(all.flatMap((result) => result.ok ? [] : [result.error]));
	}

	const db = { host: dbHost.value, port: dbPort.value, user: dbUser.value, database: dbName.value };
	Object.defineProperty(db, "password", { value: dbPassword.value, enumerable: false });

	return ok(Object.freeze({
		httpHost: httpHost.value,
		httpPort: httpPort.value,
		db: Object.freeze(db) as DbConfig,
		session: Object.freeze({
			cookieName: cookieSecure.value ? "__Host-sid" : "sid",
			cookieSecure: cookieSecure.value,
		}),
		allowedOrigins: allowedOrigins.value,
	}));
}