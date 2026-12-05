import type { LoginRequest, RegisterRequest } from "./api.ts";

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 32;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

const USERNAME_CHARSET = /^[A-Za-z0-9_]+$/;

export type ParseResult<T> =
	| { ok: true; value: T }
	| { ok: false; errors: Partial<Record<keyof T, string>> };

export function validateUsername(username: string): string | null {
	if (username.length < USERNAME_MIN || username.length > USERNAME_MAX) {
		return `must be ${USERNAME_MIN} to ${USERNAME_MAX} characters`;
	}
	if (!USERNAME_CHARSET.test(username)) {
		return "may contain only letters A-Z, digits and _";
	}

	return null;
}

export function normalizePassword(password: string): string {
	return password.normalize("NFKC");
}

export function validatePassword(password: string): string | null {
	if (!password.isWellFormed()) {
		return "contains invalid characters";
	}
	const length = [...password].length;
	if (length < PASSWORD_MIN) {
		return `must be at least ${PASSWORD_MIN} characters`;
	}
	if (length > PASSWORD_MAX) {
		return `must be at most ${PASSWORD_MAX} characters`;
	}

	return null;
}

function own(record: Record<string, unknown>, name: string): unknown {
	return Object.hasOwn(record, name) ? record[name] : undefined;
}

function typeProblem(value: unknown): string | null {
	if (value === undefined) {
		return "is required";
	}
	if (typeof value !== "string") {
		return "must be a string";
	}

	return null;
}

export function parseRegisterRequest(input: unknown): ParseResult<RegisterRequest> {
	if (typeof input !== "object" || input === null || Array.isArray(input)) {
		return { ok: false, errors: { username: "is required", password: "is required" } };
	}

	const record = input as Record<string, unknown>;
	const errors: Partial<Record<keyof RegisterRequest, string>> = {};
	const rawUsername = own(record, "username");
	const usernameProblem = typeProblem(rawUsername) ?? validateUsername(rawUsername as string);
	if (usernameProblem !== null) {
		errors.username = usernameProblem;
	}

	const rawPassword = own(record, "password");
	let password = "";
	let passwordProblem = typeProblem(rawPassword);
	if (passwordProblem === null) {
		password = normalizePassword(rawPassword as string);
		passwordProblem = validatePassword(password);
	}
	if (passwordProblem !== null) {
		errors.password = passwordProblem;
	}
	if (errors.username !== undefined || errors.password !== undefined) {
		return { ok: false, errors };
	}

	return { ok: true, value: { username: rawUsername as string, password } };
}

export function parseLoginRequest(input: unknown): ParseResult<LoginRequest> {
	if (typeof input !== "object" || input === null || Array.isArray(input)) {
		return {
			ok: false,
			errors: {
				username: "is required",
				password: "is required",
			}
		};
	}

	const record = input as Record<string, unknown>;
	const errors: Partial<Record<keyof LoginRequest, string>> = {};
	const rawUsername = own(record, "username");
	const usernameProblem = typeProblem(rawUsername);
	if (usernameProblem !== null) {
		errors.username = usernameProblem;
	}

	const rawPassword = own(record, "password");
	const passwordProblem = typeProblem(rawPassword);
	if (passwordProblem !== null) {
		errors.password = passwordProblem;
	}

	if (errors.username !== undefined || errors.password || undefined) {
		return {
			ok: false,
			errors,
		};
	}

	return {
		ok: true,
		value: {
			username: rawUsername as string,
			password: normalizePassword(rawPassword as string),
		},
	};
}