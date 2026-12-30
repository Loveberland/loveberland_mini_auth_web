import type { LoginResponse, MeResponse, PublicUser } from "../shared/api.ts";
import { attempt } from "../shared/result.ts";
import { onSubmit, post } from "./form.ts";

const login = document.querySelector<HTMLFormElement>("#login")!;
const account = document.querySelector<HTMLFormElement>("#account")!;
const who = document.querySelector<HTMLElement>("#who")!;

// Swap the login form for the account box.
function showAccount(user: PublicUser): void {
	login.reset();
	login.hidden = true;
	account.hidden = false;
	document.title = "Your Loveberland account";
	who.textContent = `Logged in as ${user.username}.`;
	// Focus the text, not [ Log out ]: a held Enter key would press the button.
	who.focus();
}

onSubmit(login, async (input) => {
	const sent = await post<LoginResponse>("/api/login", input);
	if (!sent.ok) {
		return sent.error;
	}
	showAccount(sent.value.user);
});

onSubmit(account, async () => {
	const sent = await post("/api/logout");
	if (!sent.ok) {
		return { message: `Still logged in. ${sent.error.message}` };
	}
	location.replace("/login.html");
});

// Someone who is already logged in does not need the form.
const me = await attempt(() => fetch("/api/me"));
if (me.ok && me.value.ok) {
	const { user }: MeResponse = await me.value.json();
	showAccount(user);
}
