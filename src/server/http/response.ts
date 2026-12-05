import type * as http from "node:http";
import type { ErrorResponse } from "../../shared/api.ts";
import type { HttpError } from "./errors.ts";
import { realpathSync } from "node:fs";

type HeaderMap = Readonly<Record<string, string>>;

export type Json = 
	| null
	| boolean 
	| number
	| string
	| readonly Json[]
	| { readonly [key: string]: Json | undefined };

export type Reply = {
	readonly status: number;
	readonly body?: Json;
	readonly headers?: HeaderMap;
};

export function json(status: number, body: Json, headers: HeaderMap = {}): Reply {
	return {
		status,
		body,
		headers,
	};
}

export function noContent(headers: HeaderMap = {}): Reply {
		return {
			status: 204,
			headers,
		};
}

export function sendJson(res: http.ServerResponse, status: number, data: Json, headers: HeaderMap = {}): void {
	const body = JSON.stringify(data);
	res.writeHead(status, {
		...headers,
		"Content-Type": "application/json; charset=utf-8",
		"Content-Length": Buffer.byteLength(body, "utf8"),
		"Cache-Control": "no-store",
		"X-Content-Type-Options": "nosniff",
	});
	res.end(body);
}

export function sendReply(res: http.ServerResponse, reply: Reply): void {
	if (reply.body === undefined) {
		res.writeHead(
			reply.status,
			{
				...reply.headers,
				"Cache-Control": "no-store",
			}
		);
		res.end();
		return;
	}

	sendJson(res, reply.status, reply.body, reply.headers);
}

export function sendError(res: http.ServerResponse, error: HttpError): void {
	const body: ErrorResponse = error.fields === undefined
		? { error: { code: error.code, message: error.message } }
		: { error: { code: error.code, message: error.message, fields: error.fields } };

	sendJson(res, error.status, body, error.headers);
}