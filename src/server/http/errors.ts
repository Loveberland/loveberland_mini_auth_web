import type { ErrorCode, FieldErrors } from "../../shared/api.ts";

export type HttpErrorExtra = {
    readonly headers?: Readonly<Record<string, string>>;
    readonly fields?: FieldErrors;
};

export class HttpError extends Error {
    readonly status: number;
    readonly code: ErrorCode;
    readonly extra: HttpErrorExtra;

    constructor(status: number, code: ErrorCode, message: string, extra: HttpErrorExtra = {}) {
        super(message);
        this.name = "HttpError";
        this.status = status;
        this.code = code;
        this.extra = extra;
    }
};