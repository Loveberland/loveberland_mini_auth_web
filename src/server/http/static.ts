import * as fs from "node:fs";
import * as fsp from "node:fs/promises";
import type * as http from "node:http";
import * as path from "node:path";
import * as stream from "node:stream/promises";
import { attempt } from "../../shared/result.ts";
import { messageOf } from "./errors.ts";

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
	".woff2": "font/woff2",
};

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
	"Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; "
		+ "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
	"X-Content-Type-Options": "nosniff",
	"Referrer-Policy": "no-referrer",
	"Cross-Origin-Opener-Policy": "same-origin",
};

type Found = {
	readonly file: string;
	readonly size: number;
	readonly type: string;
};

function inside(dir: string, candidate: string): boolean {
	return candidate.startsWith(dir + path.sep);
}

async function resolve(pathname: string): Promise<Found | null> {
	const mount = MOUNTS.find((m) => pathname.startsWith(m.prefix));
	if (mount === undefined) {
		return null;
	}
	const relative = pathname.slice(mount.prefix.length);
	if (relative.includes("%")) {
		return null;
	}
	if (relative.split("/").some((segment) => segment.startsWith("."))) {
		return null;
	}
	const candidate = path.resolve(mount.dir, relative);
	const type = TYPES[path.extname(candidate).toLowerCase()];
	if (!inside(mount.dir, candidate) || type === undefined) {
		return null;
	}
	const real = await attempt(() => fsp.realpath(candidate));
	const realDir = await attempt(() => fsp.realpath(mount.dir));
	if (!real.ok || !realDir.ok || !inside(realDir.value, real.value)) {
		return null;
	}
	const file = real.value;
	const stat = await attempt(() => fsp.stat(file));
	if (!stat.ok || !stat.value.isFile()) {
		return null;
	}

	return { file, size: stat.value.size, type };
}

function sendText(res: http.ServerResponse, status: number, text: string, headers: Readonly<Record<string, string>> = {}): void {
	res.writeHead(status, {
		...SECURITY_HEADERS,
		...headers,
		"Content-Type": "text/plain; charset=utf-8",
		"Content-Length": Buffer.byteLength(text),
		"Cache-Control": "no-store",
	});
	res.end(text);
}

function isPrematureClose(cause: unknown): boolean {
	return typeof cause === "object" && cause !== null && "code" in cause
		&& cause.code === "ERR_STREAM_PREMATURE_CLOSE";
}

export async function serveStatic(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
	if (req.method !== "GET" && req.method !== "HEAD") {
		sendText(res, 405, "method not allowed\n", { Allow: "GET, HEAD" });
		return;
	}
	const url = URL.parse(req.url ?? "/", "http://placeholder");
	if (url === null) {
		sendText(res, 400, "bad request\n");
		return;
	}
	if (url.pathname === "/") {
		res.writeHead(302, { ...SECURITY_HEADERS, Location: "/login.html", "Content-Length": 0 });
		res.end();
		return;
	}

	const found = await resolve(url.pathname);
	if (found === null) {
		sendText(res, 404, "not found\n");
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
	const sent = await attempt(() => stream.pipeline(fs.createReadStream(found.file), res));
	if (!sent.ok && !isPrematureClose(sent.error)) {
		console.error(`static ${url.pathname} failed: ${messageOf(sent.error)}`);
	}
}