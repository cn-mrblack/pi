// The one message a cancelled sign-in carries. Pi-ai's OAuth flows throw this same English text when their signal
// aborts, so every comparison in coding-agent reads this constant instead of translated wording: it is a value that
// gets compared, and the sentence a person sees is translated where it is shown (e.g. cli/auth-login.ts).

/** The message every cancelled sign-in carries. English on purpose — callers compare against it. */
export const LOGIN_CANCELLED_MESSAGE = "Login cancelled";

/** Whether an error came from the user cancelling a sign-in rather than the login failing. */
export function isLoginCancelled(error: unknown): boolean {
	return error instanceof Error && error.message === LOGIN_CANCELLED_MESSAGE;
}
