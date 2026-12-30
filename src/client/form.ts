import type { FieldErrors } from "../shared/api.ts";
import { attempt, err, ok } from "../shared/result.ts";
import type { Result } from "../shared/result.ts";

// What to tell the user, and which field to send them back to.
export type Failure = {
	readonly message: string;
	readonly field?: string;
};

const password = document.querySelector<HTMLInputElement>("#password")!;
const toggle = document.querySelector<HTMLButtonElement>("#show")!;

// Show or hide the typed password.
function reveal(shown: boolean): void {
	password.type = shown ? "text" : "password";
	toggle.textContent = shown ? "[ Hide ]" : "[ Show ]";
	toggle.ariaLabel = shown ? "Hide password" : "Show password";
}

toggle.addEventListener("click", () => reveal(password.type === "password"));
document.addEventListener("keydown", (event) => {
	if (event.key === "F2") {
		toggle.click();
	}
	// A held Enter counts once, or it would close the dialog it just opened.
	if (event.key === "Enter" && event.repeat) {
		event.preventDefault();
	}
});

// Turn { username: "is required" } into "Username is required."
function explain(fields: FieldErrors): Failure {
	const message = Object.entries(fields)
		.map(([name, problem]) => `${name.charAt(0).toUpperCase()}${name.slice(1)} ${problem}.`)
		.join("\n");

	return { message, field: Object.keys(fields)[0] };
}

// POST JSON to the API and put any failure into words.
export async function post<T>(path: string, body: unknown = {}): Promise<Result<T, Failure>> {
	const sent = await attempt(async () => {
		const response = await fetch(path, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		});
		return { response, reply: response.status === 204 ? undefined : await response.json() };
	});
	if (!sent.ok) {
		return err({ message: "Cannot reach the server. Check your connection." });
	}
	const { response, reply } = sent.value;
	if (response.ok) {
		return ok(reply);
	}
	if (response.status === 401) {
		return err({ message: "Wrong username or password.", field: "password" });
	}
	if (response.status === 429) {
		const minutes = Math.ceil(Number(response.headers.get("Retry-After")) / 60) || 1;
		return err({ message: `Too many tries. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.` });
	}
	const fields: FieldErrors | undefined = reply.error?.fields;

	return err(fields ? explain(fields) : { message: "The server had a problem. Try again in a minute." });
}

// Run a form: one send at a time, and any failure shows in its alert line.
export function onSubmit(
	form: HTMLFormElement,
	send: (input: Record<string, FormDataEntryValue>) => Promise<Failure | undefined>,
): void {
	const alert = form.querySelector("[role=alert]")!;
	form.addEventListener("submit", async (event) => {
		event.preventDefault();
		if (form.ariaBusy === "true") {
			return;
		}
		form.ariaBusy = "true";
		alert.textContent = "";
		// Browsers remember what was sent from a visible text field, so hide the password first.
		reveal(false);
		const failure = await send(Object.fromEntries(new FormData(form)));
		form.ariaBusy = null;
		alert.textContent = failure?.message ?? "";
		const wrong = form.querySelector<HTMLInputElement>(`[name="${failure?.field}"]`);
		wrong?.focus();
		wrong?.select();
	});
}
