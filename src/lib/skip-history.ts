import { afterNavigate, beforeNavigate, goto } from '$app/navigation';

// Keeps the calling page out of the back stack, for edit pages: Back after saving should not
// reopen the form. Leaving for the page it was opened from goes back to that entry, which
// reloads its data; leaving anywhere else replaces this page's entry. Call from a page's script.
export function skipInHistory() {
	// The page this one was opened from, when it was opened by a link or redirect in the app.
	let from: string | null = null;
	let leaving = false;

	afterNavigate((nav) => {
		from = (nav.type === 'link' || nav.type === 'goto') && nav.from ? nav.from.url.pathname : null;
	});

	beforeNavigate((nav) => {
		// Back and forward already move through history; a full page load leaves the app.
		if (leaving || nav.type === 'popstate' || nav.willUnload || !nav.to?.route.id) return;
		// Staying on this page, such as a form action that doesn't redirect.
		if (nav.to.url.pathname === location.pathname) return;
		nav.cancel();
		leaving = true;
		if (nav.to.url.pathname === from) history.back();
		else goto(nav.to.url, { replaceState: true, invalidateAll: true });
	});
}
