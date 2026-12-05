import type * as http from "node:http";

export type RateResult =
	| { allowed: true }
	| { allowed: false; retryAfterSeconds: number };

type Bucket = {
	tokens: number;
	updatedAt: number;
};

export class RateLimiter {
	readonly #capacity: number;
	readonly #refillPerMs: number;
	readonly #maxKeys: number;
	readonly #buckets = new Map<string, Bucket>();

	constructor(capacity: number, windowSeconds: number, maxKeys: number)
	{
		this.#capacity = capacity;
		this.#refillPerMs = capacity / (windowSeconds * 1000);
		this.#maxKeys = maxKeys;
	}

	hit(key: string, now: number = Date.now()): RateResult
	{
		const previous = this.#buckets.get(key);
		const bucket: Bucket = previous === undefined
			? { tokens: this.#capacity, updatedAt: now }
			: {
				tokens: Math.min(this.#capacity, previous.tokens + (now - previous.updatedAt) * this.#refillPerMs),
				updatedAt: now,
			};
		this.#buckets.delete(key);

		let result: RateResult;
		if (bucket.tokens >= 1) {
			bucket.tokens -= 1;
			result = { allowed: true };
		} else {
			result = { allowed: false, retryAfterSeconds: Math.ceil((1 - bucket.tokens) / this.#refillPerMs / 1000) };
		}

		if (bucket.tokens < this.#capacity) {
			this.#buckets.set(key, bucket);
			if (this.#buckets.size > this.#maxKeys) {
				const oldest = this.#buckets.keys().next().value;
				if (oldest !== undefined) {
					this.#buckets.delete(oldest);
				}
			}
		}
		return result;
	}

	reset(key: string): void
	{
		this.#buckets.delete(key);
	}

	get size(): number
	{
		return this.#buckets.size;
	}
}

export function clientIp(req: http.IncomingMessage): string
{
	const address = req.socket.remoteAddress ?? "unknown";
	return address.startsWith("::ffff:") ? address.slice(7) : address;
}