export type ErrorCode = 
    | "bad_request"
    | "bad_json"
    | "empty_body"
    | "unsupported_media_type"
    | "payload_too_large"
    | "not_found"
    | "method_not_allowed"
    | "internal";

export type ErrorResponse = {
    error: {
        code: ErrorCode;
        message: string;
    };
};

export type HealthResponse =
    | { status: "ok" ; db: "up" }
    | { status: "unavailable"; db: "down" };