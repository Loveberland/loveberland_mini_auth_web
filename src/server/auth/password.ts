import * as crypto from "node:crypto";
import { hasUncaughtExceptionCaptureCallback } from "node:process";
import * as util from "node:util";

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
    memory: number;
    passes: number;
    parallelism: number;
    salt: Buffer;
    tag: Buffer;
};

function encode(bytes: Buffer): string {
    return bytes.toString("base64").replace(/=+$/, "");
}

function parse(phc: string): StoredHash {
    const match = PHC.exec(phc);
    if (match === null) {
        throw new Error("error");
    }

    const memory = Number(match[1] ?? "");
    const passes = Number(match[2] ?? "");
    const parallelism = Number(match[3] ?? "");
    if (parallelism < 1 || parallelism > MAX_PARALLELISM
        || passes < 1 || passes > MAX_PASSES
        || memory < 8 * parallelism || memory > MAX_MEMORY_KIB) {
        throw new Error(`stored password hash has out-of-bounds parameters m = ${memory}, t = ${passes}, p = ${parallelism}`);
    }

    return {
        memory,
        passes,
        parallelism,
        salt: Buffer.from(match[4] ?? "", "base64"),
        tag: Buffer.from(match[5] ?? "", "base64"),
    };
}

export async function hashPassword(password: string): Promise<string> {
    const salt = crypto.randomBytes(SALT_BYTES);
    const tag = await argon2("argon2id", {
        message: password,
        nonce: salt,
        parallelism: PARALLELISM,
        tagLength: TAG_BYTES,
        memory: MEMORY_KIB,
        passes: PASSES,
    });

    return `$argon2id$v=19$m=${MEMORY_KIB},t=${PASSES},p=${PARALLELISM}$${encode(salt)}$${encode(tag)}`;
}

export async function verifyPassword(password: string, phc: string): Promise<boolean> {
    const stored = parse(phc);
    const tag = await argon2("argon2id", {
        message: password,
        nonce: stored.salt,
        parallelism: stored.parallelism,
        tagLength: stored.tag.length,
        memory: stored.memory,
        passes: stored.passes,
    });

    return tag.length === stored.tag.length && crypto.timingSafeEqual(tag, stored.tag);
}

export function needRehash(phc: string): boolean {
    const stored = parse(phc);

    return stored.memory !== MEMORY_KIB || stored.passes !== PASSES
        || stored.parallelism !== PARALLELISM || stored.tag.length !== TAG_BYTES;
}

const DUMMY_HASH = await hashPassword(crypto.randomBytes(32).toString("base64url"));

export async function verifyDummy(password: string): Promise<false> {
    await verifyPassword(password, DUMMY_HASH);

    return false;
}