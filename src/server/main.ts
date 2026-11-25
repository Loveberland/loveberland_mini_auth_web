import { MIN_PASSWORD_LENGTH, checkPassword } from "../shared/validation.ts";
import type { RegisterRequest } from "../shared/validation.ts";

const sample: RegisterRequest = {
    username: "alice",
    password: "short",
};

console.log(`minimum password length: ${MIN_PASSWORD_LENGTH}`);
console.log(`check "${sample.password}": ${checkPassword(sample.password) ?? "ok"}`);