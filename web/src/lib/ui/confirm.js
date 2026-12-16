// For use:enhance on a form whose action should be confirmed in a dialog first (remove, revoke, leave).
// Without JavaScript the form submits at once, as before.
//   <form use:enhance={confirmFirst((form, go) => { ...open a dialog; on confirm call go() })}>

/** @param {(form: HTMLFormElement, go: () => void) => void} ask @returns {import('@sveltejs/kit').SubmitFunction} */
export function confirmFirst(ask) {
	/** @type {HTMLFormElement | null} */
	let approved = null;
	return ({ formElement, cancel }) => {
		if (approved === formElement) {
			approved = null;
			return;
		}
		cancel();
		ask(formElement, () => {
			approved = formElement;
			formElement.requestSubmit();
		});
	};
}
