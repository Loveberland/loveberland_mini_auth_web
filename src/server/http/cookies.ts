export function readCookie(header: string | undefined, name: string): string | null {
	for (const pair of (header ?? "").split(";")) {
		const eq = pair.indexOf("=");
		if (eq > 0 && pair.slice(0, eq).trim() === name) {
			return pair.slice(eq + 1).trim();
		}
	}

	return null;
}

export function serializeCookie(name: string, value: string, maxAge: number, secure: boolean): string {
	const cookie = `${name}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax; HttpOnly`;

	return secure ? `${cookie}; Secure` : cookie;
}