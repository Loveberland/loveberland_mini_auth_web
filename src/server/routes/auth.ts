import type * as http from "node:http";
import type pg from "pg";
import type { RegisterResponse } from "../../shared/api.ts";
import { parseRegisterRequest } from "../../shared/validation.ts";
import { hashPassword } from "../auth/password.ts";
import { insertUser } from "../db/user.ts";
import { readJson } from "../http/body.ts";
import { HttpError } from "../http/errors.ts";
import type { Handler, Router } from "../http/router.ts";
import { sendJson } from "../http/response.ts";

function postRegister(pool: pg.Pool): Handler {
    return async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
        const parsed = parseRegisterRequest(await readJson(req));
        if (!parsed.ok) {
            throw new HttpError(400, "validation_failed", "some fields are invalid", { fields: parsed.errors });
        }

        const { username, password } = parsed.value;
        const passwordHash = await hashPassword(password);
        const result = await insertUser(pool, username, passwordHash);
        if (!result.ok) {
            throw new HttpError(409, "username_taken", "that username is already taken",
                { fields: { username: "is already taken" } }
            );
        }

        const body: RegisterResponse = { user: result.user };
        sendJson(res, 201, body);
    };
}

export function register(router: Router, pool: pg.Pool): void {
    router.add("POST", "/api/register", postRegister(pool));
}