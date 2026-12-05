import * as fs from "node:fs";
import * as fsp from "node:fs/promises";
import type * as http from "node:http";
import * as path from "node:path";
import * as stream from "node:stream/promises";

const ROOT = path.resolve(import.meta.dirname, "../../..");

type Mount = {
	readonly prefix: string;
	readonly dir: string;
};

const MOUNTS: readonly Mount[] = [
	{ prefix: "/assets/client/", dir: path.join(ROOT, "dist", "client") },
	{ prefix: "/assets/shared/", dir: path.join(ROOT, "dist", "shared") },
	{ prefix: "/", dir: path.join(ROOT, "public") },
];

const TYPES: Readonly<Record<string, string>> = {
	".html": "text/html; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".map": "application/json; charset=utf-8",
	".svg": "image/svg+xml",
	".png": "image/png",
	".ico": "image/x-icon",
};

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
	"Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; "
		+ "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
	"X-Content-Type-Options": "nosniff",
	"Referrer-Policy": "no-referrer",
	"Cross-Origin-Opener-Policy": "same-origin",
};

type Resolved =
	| { ok: true; file: string; size: number; type: string }
	| { ok: false; status: 400 | 404 };

function inside(dir: string, candidate: string): boolean
{
	return candidate.startsWith(dir + path.sep);
}

async function resolve(pathname: string): Promise<Resolved>
{
	const mount = MOUNTS.find((m) => pathname.startsWith(m.prefix));
	if (mount === undefined) {
		return { ok: false, status: 404 };
	}
	let relative: string;
	try {
		relative = decodeURIComponent(pathname.slice(mount.prefix.length));
	} catch {
		return { ok: false, status: 400 };
	}
	if (relative.includes("\0")) {
		return { ok: false, status: 400 };
	}
	if (relative.split("/").some((segment) => segment.startsWith("."))) {
		return { ok: false, status: 404 };
	}
	const candidate = path.resolve(mount.dir, relative);
	const type = TYPES[path.extname(candidate).toLowerCase()];
	if (!inside(mount.dir, candidate) || type === undefined) {
		return { ok: false, status: 404 };
	}
	try {
		const real = await fsp.realpath(candidate);
		const realDir = await fsp.realpath(mount.dir);
		const stat = await fsp.stat(real);
		if (!inside(realDir, real) || !stat.isFile()) {
			return { ok: false, status: 404 };
		}
		return { ok: true, file: real, size: stat.size, type };
	} catch {
		return { ok: false, status: 404 };
	}
}

function sendText(res: http.ServerResponse, status: number, text: string, headers: Readonly<Record<string, string>> = {}): void
{
	res.writeHead(status, {
		...SECURITY_HEADERS,
		...headers,
		"Content-Type": "text/plain; charset=utf-8",
		"Content-Length": Buffer.byteLength(text),
		"Cache-Control": "no-store",
	});
	res.end(text);
}

export async function serveStatic(req: http.IncomingMessage, res: http.ServerResponse): Promise<void>
{
	if (req.method !== "GET" && req.method !== "HEAD") {
		sendText(res, 405, "method not allowed\n", { Allow: "GET, HEAD" });
		return;
	}
	let pathname: string;
	try {
		pathname = new URL(req.url ?? "/", "http://placeholder").pathname;
	} catch {
		sendText(res, 400, "bad request\n");
		return;
	}
	if (pathname === "/") {
		res.writeHead(302, { ...SECURITY_HEADERS, Location: "/login.html", "Content-Length": 0 });
		res.end();
		return;
	}

	const found = await resolve(pathname);
	if (!found.ok) {
		sendText(res, found.status, found.status === 400 ? "bad request\n" : "not found\n");
		return;
	}
	res.writeHead(200, {
		...SECURITY_HEADERS,
		"Content-Type": found.type,
		"Content-Length": found.size,
		"Cache-Control": "no-cache",
	});
	if (req.method === "HEAD") {
		res.end();
		return;
	}
	await stream.pipeline(fs.createReadStream(found.file), res);
}