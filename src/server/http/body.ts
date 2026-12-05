import type * as http from "node:http";
import { HttpError } from "./errors.ts";
import { resolve } from "node:dns";

export const DEFAULT_JSON_LIMIT = 16 * 1024

const utf8 = new TextDecoder("utf-8", { fatal: true });

function isJson(contentType: string | undefined): boolean {
    if (contentType === undefined) {
        return false;
    }

    const mediaType = (contentType.split(";", 1)[0] ?? "").trim().toLowerCase();
    return mediaType === "application/json";
}

function tooLarge(limit: number): HttpError {
    return new HttpError(413, "payload_too_large", `body must be at most ${limit} bytes`, { headers: { Connection: "close" } });
}

function parse(chunks: Buffer[], length: number): unknown {
    if (length === 0) {
        throw new HttpError(400, "empty_body", "request body is empty");
    }

    let text: string;
    try {
        text = utf8.decode(Buffer.concat(chunks, length));
    } catch {
        throw new HttpError(400, "bad_json", "request body is not valid UTF-8");
    }
    try {
        return JSON.parse(text) as unknown;
    } catch {
        throw new HttpError(400, "bad_json", "request body is not valid JSON");
    }
}

export function readJson(req: http.IncomingMessage, limit: number = DEFAULT_JSON_LIMIT): Promise<unknown> {
    if (!isJson(req.headers["content-type"])) {
        return Promise.reject(new HttpError(415, "unsupported_media_type", "Content-Type must be application/json"));
    }
    if (Number(req.headers["content-length"]) > limit) {
        return Promise.reject(tooLarge(limit));
    }

    return new Promise((resolve, reject) => {
        const chunks: Buffer[] = [];
        let recieved = 0;

        function cleanup(): void {
            req.off("data", onData);
            req.off("end", onEnd);
            req.off("error", onError);
            req.off("close", onClose);
        }

        function onData(chunk: Buffer): void {
            recieved += chunk.length;
            if (recieved > limit) {
                cleanup();
                req.pause();
                reject(tooLarge(limit));
                return;
            }
            chunks.push(chunk);
        }

        function onEnd(): void {
            cleanup();
            try {
                resolve(parse(chunks, recieved));
            } catch (err) {
                reject(err);
            }
        }

        function onError(err: Error): void {
            cleanup();
            reject(err);
        }

        function onClose(): void {
            cleanup();
            reject(new Error("client closed the connection before the body was complete"));
        }

        req.on("data", onData);
        req.on("end", onEnd);
        req.on("error", onError);
        req.on("close", onClose);
    });
}