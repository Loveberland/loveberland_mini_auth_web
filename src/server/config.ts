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
    readonly allowedOrigins: readonly string[];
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

function origins(name: string): readonly string[]
{
	const list = required(name).split(",").map((s) => s.trim()).filter((s) => s !== "");
	for (const origin of list) {
		let canonical: string | null = null;
		try {
			canonical = new URL(origin).origin;
		} catch {
			canonical = null;
		}
		if (canonical !== origin) {
			throw new Error(`config: ${name} entry "${origin}" is not an origin like http://127.0.0.1:3000`);
		}
	}
	if (list.length === 0) {
		throw new Error(`config: ${name} must list at least one origin`);
	}
	return Object.freeze(list);
}

export const config: Config = Object.freeze({
    httpHost: required("HTTP_HOST"),
    httpPort: port("HTTP_PORT"),
    db: db(),
    session: session(),
    allowedOrigins: origins("ALLOWED_ORIGINS"),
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