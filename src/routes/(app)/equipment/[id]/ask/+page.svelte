<script lang="ts">
	import ChatHistory from '$lib/components/app/ChatHistory.svelte';
	import ChatPanel from '$lib/components/app/ChatPanel.svelte';
	import PageHeader from '$lib/components/app/PageHeader.svelte';
	import type { Proposal } from '$lib/chat';

	let { data } = $props();
	// Kept in the page's snapshot, so opening an item from a proposal and coming back keeps it.
	let proposals = $state<Proposal[]>([]);
	export const snapshot = {
		capture: () => $state.snapshot(proposals),
		restore: (saved: Proposal[]) =>
			(proposals = saved.map((p) => (p.state === 'busy' ? { ...p, state: 'open' } : p)))
	};
</script>

<div class="flex h-dvh flex-col pb-[env(safe-area-inset-bottom)]">
	<PageHeader title="Ask about {data.item.name}" back="/equipment/{data.item.id}">
		{#snippet actions()}
			<ChatHistory
				chats={data.chats}
				current={data.chat?.id ?? null}
				href="/equipment/{data.item.id}/ask"
			/>
		{/snippet}
	</PageHeader>
	<ChatPanel
		bind:proposals
		endpoint="/api/chat"
		payload={{ equipmentId: data.item.id }}
		applyTo={data.item.id}
		chat={data.chat}
		intro="Answers use this item's details and maintenance history."
		starters={[
			'What routine maintenance does this need?',
			'What do its recent logs suggest?',
			'What are common failure points?'
		]}
	/>
</div>
