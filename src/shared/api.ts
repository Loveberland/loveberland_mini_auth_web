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
	| "method_not_allowed"
	| "internal";

export type FieldErrors = Readonly<Partial<Record<string, string>>>;

export type ErrorResponse = {
    error: {
        code: ErrorCode;
        message: string;
        fields?: FieldErrors;
    };
};

export type HealthResponse =
    | { status: "ok" ; db: "up" }
    | { status: "unavailable"; db: "down" };

export type PublicUser = {
    id: string;
    username: string;
};

export type RegisterRequest = {
    username: string;
    password: string;
};

export type RegisterResponse = {
    user: PublicUser;
};

export type LoginRequest = {
    username: string;
    password: string;
};

export type LoginResponse = {
    user: PublicUser;
};

export type MeResponse = {
    user: PublicUser;
};