import type * as http from "node:http";
import type { ErrorCode, ErrorResponse } from "../../shared/api.ts";

export function sendJson(res: http.ServerResponse, status: number, data: unknown, headers: Readonly<Record<string, string>> = {}): void {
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

export function sendError(res: http.ServerResponse, status: number, code: ErrorCode, message: string, headers: Readonly<Record<string, string>> = {}): void {
    const body: ErrorResponse = { error: {code, message} };
    sendJson(res, status, body, headers);
}