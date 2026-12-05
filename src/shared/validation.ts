import type { LoginRequest, RegisterRequest } from "./api.ts";
import { andThen, err, ok } from "./result.ts";
import type { Result } from "./result.ts";

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 32;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

const USERNAME_CHARSET = /^[A-Za-z0-9_]+$/;

export type FieldProblems<T> = Partial<Record<keyof T, string>>;
export type ParseResult<T> = Result<T, FieldProblems<T>>;

type Credentials = {
	username: string;
	password: string;
};

export function validateUsername(username: string): Result<string, string> {
	if (username.length < USERNAME_MIN || username.length > USERNAME_MAX) {
		return err(`must be ${USERNAME_MIN} to ${USERNAME_MAX} characters`);
	}
	if (!USERNAME_CHARSET.test(username)) {
		return err("may contain only letters A-Z, digits and _");
	}

	return ok(username);
}

export function normalizePassword(password: string): string {
	return password.normalize("NFKC");
}

export function validatePassword(password: string): Result<string, string> {
	if (!password.isWellFormed()) {
		return err("contains invalid characters");
	}
	const normalized = normalizePassword(password);
	const length = [...normalized].length;
	if (length < PASSWORD_MIN) {
		return err(`must be at least ${PASSWORD_MIN} characters`);
	}
	if (length > PASSWORD_MAX) {
		return err(`must be at most ${PASSWORD_MAX} characters`);
	}

	return ok(normalized);
}

function isRecord(input: unknown): input is Record<string, unknown> {
	return typeof input === "object" && input !== null && !Array.isArray(input);
}

function stringField(record: Record<string, unknown>, name: string): Result<string, string> {
	const value = Object.hasOwn(record, name) ? record[name] : undefined;
	if (value === undefined) {
		return err("is required");
	}
	if (typeof value !== "string") {
		return err("must be a string");
	}

	return ok(value);
}

function combine(username: Result<string, string>, password: Result<string, string>): ParseResult<Credentials> {
	if (username.ok && password.ok) {
		return ok({ username: username.value, password: password.value });
	}
	const problems: FieldProblems<Credentials> = {};
	if (!username.ok) {
		problems.username = username.error;
	}
	if (!password.ok) {
		problems.password = password.error;
	}

	return err(problems);
}

export function parseRegisterRequest(input: unknown): ParseResult<RegisterRequest> {
	if (!isRecord(input)) {
		return err({ username: "is required", password: "is required" });
	}

	return combine(
		andThen(stringField(input, "username"), validateUsername),
		andThen(stringField(input, "password"), validatePassword),
	);
}

export function parseLoginRequest(input: unknown): ParseResult<LoginRequest> {
	if (!isRecord(input)) {
		return err({ username: "is required", password: "is required" });
	}

	return combine(
		stringField(input, "username"),
		andThen(stringField(input, "password"), (password) => ok(normalizePassword(password))),
	);
}