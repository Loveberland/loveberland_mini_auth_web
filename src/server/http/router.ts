import type * as http from "node:http";
import { attempt, err, ok } from "../../shared/result.ts";
import type { Result } from "../../shared/result.ts";
import { httpError, internalError } from "./errors.ts";
import type { HttpError } from "./errors.ts";
import { sendError, sendReply } from "./response.ts";
import type { Reply } from "./response.ts";

export type Handler = (req: http.IncomingMessage) => Promise<Result<Reply, HttpError>>;

function describe(cause: unknown): string {
	if (!(cause instanceof Error)) {
		return String(cause);
	}

	const fields = cause as Error & { code?: unknown; constraint?: unknown; table?: unknown };
	let line = `${cause.name}: ${cause.message}`;
	for (const key of ["code", "constraint", "table"] as const) {
		if (fields[key] !== undefined) {
			line += ` ${key}=${String(fields[key])}`;
		}
	}

	const frames = cause.stack?.split("\n").slice(1).join("\n") ?? "";

	return frames === "" ? line : `${line}\n${frames}`;
}

function forbiddenOrigin(): HttpError {
	return httpError(
		403,
		"forbidden_origin",
		"cross-origin requests are not allowed"
	);
}

export class Router {
	readonly #routes = new Map<string, Map<string, Handler>>;
	readonly #allowedOrigins: ReadonlySet<string>;

	constructor(allowedOrigins: readonly string[]) {
		this.#allowedOrigins = new Set(allowedOrigins);
	}

	add(method: string, path: string, handler: Handler): void {
		let methods = this.#routes.get(path);
		if (methods === undefined) {
			methods = new Map();
			this.#routes.set(path, methods);
		}

		methods.set(method, handler);
	}

	async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
		const result = await this.#run(req);
		if (res.destroyed) {
			return;
		}
		if (result.ok) {
			sendReply(res, result.value);
			return;
		}
		if (result.error.cause !== undefined) {
			console.error(`${req.method} ${req.url} failed: ${describe(result.error.cause)}`);
		}

		sendError(res, result.error);
	}

	async #run(req: http.IncomingMessage): Promise<Result<Reply, HttpError>> {
		const origin = this.#checkOrigin(req);
		if (!origin.ok) {
			return origin;
		}

		const handler = this.#find(req);
		if (!handler.ok) {
			return handler;
		}

		const outcome = await attempt(() => handler.value(req));
		if (!outcome.ok) {
			return err(internalError(outcome.error));
		}

		return outcome.value;
	}

	#checkOrigin(req: http.IncomingMessage): Result<void, HttpError> {
		if (req.method === "GET" || req.method == "HEAD") {
			return ok(undefined);
		}

		const site = req.headers["sec-fetch-site"];
		if (site !== undefined) {
			return site === "same-origin" ? ok(undefined) : err(forbiddenOrigin());
		}

		const origin = req.headers.origin;
		if (origin !== undefined && !this.#allowedOrigins.has(origin)) {
			return err(forbiddenOrigin());
		}

		return ok(undefined);
	}

	#find(req: http.IncomingMessage): Result<Handler, HttpError> {
		const url = URL.parse(req.url ?? "/", "http://placeholder");
		if (url === null) {
			return err(httpError(400, "bad_request", "malformed request target"));
		}

		const methods = this.#routes.get(url.pathname);
		if (methods === undefined) {
			return err(httpError(404, "not_found", "no such endpoint"));
		}

		const handler = methods.get(req.method ?? "");
		if (handler === undefined) {
			const allow = [...methods.keys()].join(", ");
			return err(
				httpError(
					405, 
					"method_not_allowed", 
					`allowed methods: ${allow}`, 
					{ headers: { Allow: allow } }
				)
			);
		}

		return ok(handler);
	}
}