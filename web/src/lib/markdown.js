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

const CALLOUTS = { NOTE: 'Note', TIP: 'Tip', IMPORTANT: 'Important', WARNING: 'Warning', CAUTION: 'Caution' };

/** @param {string} text */
export function renderMarkdown(text) {
	const html = /** @type {string} */ (md.parse(text, { async: false }));
	// Raw HTML is escaped above, so these tags can only come from Markdown itself.
	return html
		.replace(/<table>/g, '<div class="table-wrap" tabindex="0"><table>')
		.replace(/<\/table>/g, '</table></div>')
		.replace(/<blockquote>\n<p>\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/g, (_, k) =>
			`<blockquote class="callout callout-${k.toLowerCase()}">\n<p><strong class="callout-title">${CALLOUTS[/** @type {keyof typeof CALLOUTS} */ (k)]}</strong>`
		);
}

export { esc };
