import type * as http from "node:http";
import { HttpError } from "./errors.ts";
import { sendError } from "./response.ts";

export type Handler = (req: http.IncomingMessage, res: http.ServerResponse) => void | Promise<void>;

function describe(err: unknown): string
{
	if (!(err instanceof Error)) {
		return String(err);
	}
	const fields = err as Error & { code?: unknown; constraint?: unknown; table?: unknown };
	let line = `${err.name}: ${err.message}`;
	for (const key of ["code", "constraint", "table"] as const) {
		if (fields[key] !== undefined) {
			line += ` ${key}=${String(fields[key])}`;
		}
	}
	const frames = err.stack?.split("\n").slice(1).join("\n") ?? "";
	return frames === "" ? line : `${line}\n${frames}`;
}

export class Router {
	readonly #routes = new Map<string, Map<string, Handler>>();
	readonly #allowedOrigins: ReadonlySet<string>;

	constructor(allowedOrigins: readonly string[])
	{
		this.#allowedOrigins = new Set(allowedOrigins);
	}

	add(method: string, path: string, handler: Handler): void
	{
		let methods = this.#routes.get(path);
		if (methods === undefined) {
			methods = new Map();
			this.#routes.set(path, methods);
		}
		methods.set(method, handler);
	}

	async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void>
	{
		try {
			this.#checkOrigin(req);
			const handler = this.#find(req);
			await handler(req, res);
			if (!res.headersSent) {
				throw new Error("handler returned without sending a response");
			}
		} catch (err) {
			this.#fail(req, res, err);
		}
	}

    #checkOrigin(req: http.IncomingMessage): void
	{
		if (req.method === "GET" || req.method === "HEAD") {
			return;
		}
		const site = req.headers["sec-fetch-site"];
		if (site !== undefined) {
			if (site !== "same-origin") {
				throw new HttpError(403, "forbidden_origin", "cross-origin requests are not allowed");
			}
			return;
		}
		const origin = req.headers.origin;
		if (origin !== undefined && !this.#allowedOrigins.has(origin)) {
			throw new HttpError(403, "forbidden_origin", "cross-origin requests are not allowed");
		}
	}

	#find(req: http.IncomingMessage): Handler
	{
		let path: string;
		try {
			path = new URL(req.url ?? "/", "http://placeholder").pathname;
		} catch {
			throw new HttpError(400, "bad_request", "malformed request target");
		}
		const methods = this.#routes.get(path);
		if (methods === undefined) {
			throw new HttpError(404, "not_found", "no such endpoint");
		}
		const handler = methods.get(req.method ?? "");
		if (handler === undefined) {
			const allow = [...methods.keys()].join(", ");
			throw new HttpError(405, "method_not_allowed", `allowed methods: ${allow}`, { headers: { Allow: allow } });
		}
		return handler;
	}

	#fail(req: http.IncomingMessage, res: http.ServerResponse, err: unknown): void
	{
		if (res.destroyed) {
			return;
		}
		if (err instanceof HttpError) {
			if (!res.headersSent) {
				sendError(res, err.status, err.code, err.message, err.extra);
			}
			return;
		}
		console.error(`${req.method} ${req.url} failed: ${describe(err)}`);
		if (res.headersSent) {
			res.destroy();
			return;
		}
		sendError(res, 500, "internal", "internal server error");
	}
}