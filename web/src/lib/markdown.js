// Shared by the server (cloud knowledge) and the browser (/local, knowledge read from this computer).
import { Marked } from 'marked';

const esc = (/** @type {string} */ s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
const SAFE = /^(https?:|mailto:|#|\/(?!\/)|[\w.-]+(\/[\w.-]+)*(#[\w-]*)?$)/i;

const md = new Marked({
	gfm: true,
	renderer: {
		// Raw HTML in a knowledge file is shown as text, never run.
		html: ({ text }) => esc(text)
	},
	walkTokens(token) {
		if ((token.type === 'link' || token.type === 'image') && !SAFE.test(token.href.trim())) token.href = '#';
		if (token.type === 'image' && !/^https:/i.test(token.href)) token.href = '#';
	}
});

/** @param {string} text */
export function renderMarkdown(text) {
	return /** @type {string} */ (md.parse(text, { async: false }));
}

export { esc };
