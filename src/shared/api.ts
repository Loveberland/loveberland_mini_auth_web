export type ErrorCode =
    | "bad_request"
    | "bad_json"
    | "empty_body"
    | "unsupported_media_type"
    | "payload_too_large"
    | "validation_failed"
    | "username_taken"
    | "invalid_credentials"
    | "unauthenticated"
    | "forbidden_origin"
    | "rate_limited"
    | "not_found"
    | "mehtod_not_allowed"
    | "internal";

export type FieldErrors = Readonly<Partial<Record<string, string>>>;

export type ErrorResponse = {
    error: {
        code: ErrorCode;
        message: string;
        fields?: FieldErrors;
    };
};

// GET /api/health
export type HealthResponse = 
    | { status: "ok"; db: "up" }
    | { status: "unavailable"; db: "down" };

export type PublicUser = {
    id: string;
    username: string;
};

// POST /api/register
export type RegisterRequest = {
    username: string;
    password: string;
};

// POST /api/login
export type LoginRequest = {
    username: string;
    password: string;
};

export type LoginResponse = {
    user: PublicUser;
};

// GET /api/me
export type MeResponse = {
    user: PublicUser;
};