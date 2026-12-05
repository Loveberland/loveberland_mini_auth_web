import * as buffer from "node:buffer";
import type * as http from "node:http";
import { attempt, err, ok } from "../../shared/result.ts";
import type { Result } from "../../shared/result.ts";
import { httpError, internalError } from "./errors.ts";
import type { HttpError } from "./errors.ts";
import { Connection } from "pg";
import { parse } from "node:path";

export const DEFAULT_JSON_LIMIT = 16 * 1024;

function isJson(contentType: string | undefined): boolean {
    if (contentType === undefined) {
        return false;
    }

    const mediaType = (contentType.split(";", 1)[0] ?? "").trim().toLowerCase();

    return mediaType === "application/json";
}

function tooLarge(limit: number): HttpError {
    return httpError(
        413,
        "payload_too_large",
        `body must be at most ${limit} bytes`,
        { headers: { Connection: "close" } },
    );
}

function readBody(req: http.IncomingMessage, limit: number): Promise<Result<Buffer, HttpError>> {
    return new Promise((resolve) => {
        const chunks: Buffer[] = [];
        let recieved = 0;

        function finish(result: Result<Buffer, HttpError>): void {
            req.off("data", onData);
            req.off("end", onEnd);
            req.off("error", onError);
            req.off("close", onClose);
            resolve(result);
        }

        function onData(chunk: Buffer): void {
            recieved += chunk.length;
            if (recieved > limit) {
                req.pause();
                finish(err(tooLarge(limit)));
                
                return;
            }
            
            chunks.push(chunk);
        }

        function onEnd(): void {
            finish(ok(Buffer.concat(chunks, recieved)));
        }
        
        function onError(cause: Error): void {
            finish(err(internalError(cause)));
        }
        
        function onClose(): void {
            finish(
                err(
                    internalError(
                        new Error("client closed the connection before the body was complete")
                    )
                )
            );
        }

        req.on("data", onData);
        req.on("end", onEnd);
        req.on("error", onError);
        req.on("close", onClose);
    });
}

export async function readJson(req: http.IncomingMessage, limit: number = DEFAULT_JSON_LIMIT): Promise<Result<unknown, HttpError>> {
    if (!isJson(req.headers["content-type"])) {
        return err(
            httpError(
                415,
                "unsupported_media_type",
                "Content-Type must be appliecation/json",
            )
        );
    }
    if (Number(req.headers["content-length"]) > limit) {
        return err(tooLarge(limit));
    }

    const body = await readBody(req, limit);
    if (!body.ok) {
        return body;
    }
    if (body.value.length === 0) {
        return err(
            httpError(
                400,
                "empty_body",
                "request body is empty",
            )
        );
    }
    if (!buffer.isUtf8(body.value)) {
        return err(
            httpError(
                400,
                "bad_json",
                "request body is not valid UTF-8",
            )
        );
    }

    const text = body.value.toString("utf8");
    const parsed = await attempt(() => JSON.parse(text) as unknown);
    if (!parsed.ok) {
        return err(
            httpError(
                400,
                "bad_json",
                "request body is not valid JSON",
            )
        ) 
    }
        
    return ok(parsed.value);
}