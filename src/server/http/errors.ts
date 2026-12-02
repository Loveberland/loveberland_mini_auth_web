import type { ErrorCode } from "../../shared/api.ts";

export class HttpError extends Error {
    readonly status: number;
    readonly code: ErrorCode;
    readonly headers: Readonly<Record<string, string>>;

    constructor(status: number, code: ErrorCode, message: string, headers: Record<string, string> = {}) {
        super(message);
        this.name = "HttpError";
        this.status = status;
        this.code = code;
        this.headers = headers;
    }
}