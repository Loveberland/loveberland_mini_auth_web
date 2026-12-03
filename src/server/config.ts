export type DbConfig = {
    readonly host: string;
    readonly port: number;
    readonly user: string;
    readonly password: string;
    readonly database: string;
};

export type Config = {
    readonly httpHost: string;
    readonly httpPort: number;
    readonly db: DbConfig;
    readonly session: SessionConfig;
};

function required(name: string): string {
    const value = process.env[name];
    if (value === undefined || value === "") {
        throw new Error(`config: ${name} is not set`);
    }

    return value;
}

function port(name: string): number {
    const raw = required(name);
    if (!/^[0-9]+$/.test(raw)) {
        throw new Error(`config: ${name} must be a decimal interget, got "${raw}"`);
    }

    const value = Number(raw);
    if (value < 1 || value > 65535) {
        throw new Error(`config: ${name} must be between 1 and 65535, got ${value}`);
    }

    return value;
}

function db(): DbConfig {
    const section = {
        host: required("PGHOST"),
        port: port("PGPORT"),
        user: required("PGUSER"),
        database: required("PGDATABASE"),
    };
    Object.defineProperty(section, "password", {
        value: required("PGPASSWORD"),
        enumerable: false,
    });
    
    return Object.freeze(section) as DbConfig;
}

export const config: Config = Object.freeze({
    httpHost: required("HTTP_HOST"),
    httpPort: port("HTTP_PORT"),
    db: db(),
    session: session(),
});

export type SessionConfig = {
    readonly cookieName: string;
    readonly cookieSecure: boolean;
};

function session(): SessionConfig {
    const cookieSecure = flag("COOKIE_SECURE");

    return Object.freeze({
        cookieName: cookieSecure ? "__Host-sid" : "sid",
        cookieSecure,
    });
}

function flag(name: string): boolean {
    const raw = required(name);
    if (raw === "true") {
        return true;
    }
    if (raw === "false") {
        return false;
    }

    throw new Error(`config: ${name} must be "true" or "false", got "${raw}"`);
}