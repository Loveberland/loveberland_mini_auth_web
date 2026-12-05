import type { ErrorCode, FieldErrors } from "../../shared/api.ts";

export type HttpErrorExtra = {
    readonly fields?: FieldErrors;
    readonly headers?: Readonly<Record<string, string>>;
};

export type HttpError = HttpErrorExtra & {
    readonly status: number;
    readonly code: ErrorCode;
    readonly message: string;
    readonly cause?: unknown;
};

export function httpError(status: number, code: ErrorCode, message: string, extra: HttpErrorExtra = {}): HttpError {
    return {
        ...extra,
        status,
        code,
        message,
    };
}

export function internalError(cause: unknown): HttpError {
    return {
        status: 500,
        code: "internal",
        message: "internal server error",
        cause,
    };
}

export function messageOf(cause: unknown): string {
    return cause instanceof Error ? cause.message : String(cause);
}