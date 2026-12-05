import * as crypto from "node:crypto";
import * as util from "node:util";
import { attempt, err, ok } from "../../shared/result.ts";
import type { Result } from "../../shared/result.ts";

const argon2 = util.promisify(crypto.argon2);

const MEMORY_KIB = 19_456;
const PASSES = 2;
const PARALLELISM = 1;
const SALT_BYTES = 16;
const TAG_BYTES = 32;

const MAX_MEMORY_KIB = 262_144;
const MAX_PASSES = 10;
const MAX_PARALLELISM = 8;

const PHC = /^\$argon2id\$v=19\$m=([0-9]{1,10}),t=([0-9]{1,10}),p=([0-9]{1,3})\$([A-Za-z0-9+/]{11,88})\$([A-Za-z0-9+/]{22,88})$/;

type StoredHash = {
	readonly memory: number;
	readonly passes: number;
	readonly parallelism: number;
	readonly salt: Buffer;
	readonly tag: Buffer;
};

function encode(bytes: Buffer): string {
	return bytes.toString("base64").replace(/=+$/, "");
}

function format(salt: Buffer, tag: Buffer): string {
	return `$argon2id$v=19$m=${MEMORY_KIB},t=${PASSES},p=${PARALLELISM}$${encode(salt)}$${encode(tag)}`;
}

function parse(phc: string): Result<StoredHash, string> {
	const match = PHC.exec(phc);
	if (match === null) {
		return err("stored password hash is not an argon2id PHC string");
	}
	const memory = Number(match[1] ?? "");
	const passes = Number(match[2] ?? "");
	const parallelism = Number(match[3] ?? "");
	if (parallelism < 1 || parallelism > MAX_PARALLELISM
		|| passes < 1 || passes > MAX_PASSES
		|| memory < 8 * parallelism || memory > MAX_MEMORY_KIB) {
		return err(`stored password hash has out-of-bounds parameters m=${memory}, t=${passes}, p=${parallelism}`);
	}

	return ok({
		memory,
		passes,
		parallelism,
		salt: Buffer.from(match[4] ?? "", "base64"),
		tag: Buffer.from(match[5] ?? "", "base64"),
	});
}

export async function hashPassword(password: string): Promise<Result<string, unknown>> {
	const salt = crypto.randomBytes(SALT_BYTES);
	const tag = await attempt(() => argon2("argon2id", {
		message: password,
		nonce: salt,
		parallelism: PARALLELISM,
		tagLength: TAG_BYTES,
		memory: MEMORY_KIB,
		passes: PASSES,
	}));
	if (!tag.ok) {
		return tag;
	}

	return ok(format(salt, tag.value));
}

export async function verifyPassword(password: string, phc: string): Promise<Result<boolean, unknown>> {
	const stored = parse(phc);
	if (!stored.ok) {
		return stored;
	}
	const { memory, passes, parallelism, salt, tag } = stored.value;
	const computed = await attempt(() => argon2("argon2id", {
		message: password,
		nonce: salt,
		parallelism,
		tagLength: tag.length,
		memory,
		passes,
	}));
	if (!computed.ok) {
		return computed;
	}

	return ok(computed.value.length === tag.length && crypto.timingSafeEqual(computed.value, tag));
}

export function needRehash(phc: string): boolean {
	const stored = parse(phc);
	if (!stored.ok) {
		return true;
	}
	const { memory, passes, parallelism, tag } = stored.value;

	return memory !== MEMORY_KIB || passes !== PASSES || parallelism !== PARALLELISM || tag.length !== TAG_BYTES;
}

const DUMMY_HASH = format(crypto.randomBytes(SALT_BYTES), crypto.randomBytes(TAG_BYTES));

export async function verifyDummy(password: string): Promise<void> {
	await verifyPassword(password, DUMMY_HASH);
}