const NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const VALUE = /^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]*$/;
const PATH = /^\/[\x20-\x3A\x3C-\x7E]*$/;

export type CookieAttributes = {
    readonly path: string;
    readonly maxAge: number;
    readonly httpOnly: boolean;
    readonly secure: boolean;
    readonly sameSite: "Strict" | "Lax";
};

export function parseCookies(header: string | undefined): Map<string, string> {
    const cookies = new Map<string, string>();
    if (header === undefined) {
        return cookies;
    }

    for (const pair of header.split(";")) {
        const eq = pair.indexOf("=");
        if (eq <= 0) {
            continue;
        }

        const name = pair.slice(0, eq).trim();
        let value = pair.slice(eq + 1).trim();
        if (value.length >= 2 && value.startsWith("\"") && value.endsWith("\"")) {
            value = value.slice(1, -1);
        }
        if (!NAME.test(name) || !VALUE.test(value) || cookies.has(name)) {
            continue;
        }

        cookies.set(name, value);
    }

    return cookies;
}

export function serializeCookie(name: string, value: string, attributes: CookieAttributes): string {
    if (!NAME.test(name)) {
        throw new Error("serializeCookie: invalid cookie name");
    }
    if (!VALUE.test(value)) {
        throw new Error("serializeCookie: invalid cookie value");
    }
    if (!PATH.test(attributes.path)) {
        throw new Error("serializeCookie: invalid Path");
    }

    const parts = [
        `${name}=${value}`,
        `Path=${attributes.path}`,
        `Max-Age=${Math.max(0, Math.floor(attributes.maxAge))}`,
        `SameSite=${attributes.sameSite}`,
    ];
    if (attributes.httpOnly) {
        parts.push("HttpOnly");
    }
    if (attributes.secure) {
        parts.push("Secure");
    }

    return parts.join(";");
}