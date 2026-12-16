declare global {
	namespace App {
		interface Locals {
			user: any | null;
			workspace: import('$lib/server/workspace.js').Workspace | null;
		}
	}
}
export {};
