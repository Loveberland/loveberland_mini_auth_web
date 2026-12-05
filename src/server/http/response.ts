import type * as http from "node:http";
import type { ErrorCode, ErrorResponse } from "../../shared/api.ts";

export interface HttpErrorExtra {
	readonly fields?: NonNullable<ErrorResponse["error"]["fields"]>;
	readonly headers?: Readonly<Record<string, string>>;
}

export function sendJson(res: http.ServerResponse, status: number, data: unknown, headers: Readonly<Record<string, string>> = {}): void {
	const body = JSON.stringify(data);
	if (body === undefined) {
		throw new TypeError("sendJson: data has no JSON representation (undefined, function or symbol)");
	}

	for (const [name, value] of Object.entries(headers)) {
		res.setHeader(name, value);
	}
	res.setHeader("Content-Type", "application/json; charset=utf-8");
	res.setHeader("Content-Length", Buffer.byteLength(body, "utf8"));
	res.setHeader("Cache-Control", "no-store");
	res.setHeader("X-Content-Type-Options", "nosniff");
	res.writeHead(status);
	res.end(body);
}

export function sendError(res: http.ServerResponse, status: number, code: ErrorCode, message: string, extra: HttpErrorExtra = {}): void {
	const body: ErrorResponse = extra.fields === undefined
		? { error: { code, message } }
		: { error: { code, message, fields: extra.fields } };

	sendJson(res, status, body, extra.headers);
}

export function sendNoContent(res: http.ServerResponse, headers: Readonly<Record<string, string>> = {}): void {
	res.writeHead(
		204,
		{
			...headers,
			"Cach-Control": "no-stored"
		}
	);
	res.end();
}