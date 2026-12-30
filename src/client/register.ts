import type { FieldErrors } from "../shared/api.ts";
import { parseRegisterRequest } from "../shared/validation.ts";
import { onSubmit, post } from "./form.ts";

const dialog = document.querySelector("dialog")!;
const title = dialog.querySelector("h2")!;

// Show the rules, the broken ones in red, until the reader closes them.
async function showRules(broken: FieldErrors): Promise<void> {
	title.textContent = `Fix ${Object.keys(broken).join(" & ")}`;
	for (const rule of dialog.querySelectorAll<HTMLElement>("[data-field]")) {
		rule.classList.toggle("bg-alert", rule.dataset.field! in broken);
	}
	dialog.showModal();
	await new Promise((resolve) => dialog.addEventListener("close", resolve, { once: true }));
}

onSubmit(document.querySelector<HTMLFormElement>("#register")!, async (input) => {
	const parsed = parseRegisterRequest(input);
	if (!parsed.ok) {
		await showRules(parsed.error);
		return { message: "", field: Object.keys(parsed.error)[0] };
	}
	const created = await post("/api/register", parsed.value);
	if (!created.ok) {
		return created.error;
	}
	// The account exists now, so if this login fails the login page says so.
	const entered = await post("/api/login", parsed.value);
	location.replace(entered.ok ? "/login.html" : "/login.html#created");
});
