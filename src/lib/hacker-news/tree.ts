import type { OfficialItem } from "./codec";

type ItemLoader = (itemId: number) => Promise<OfficialItem | null>;

// Keep two slots open for pending bulk requests under Workers' six-connection limit.
const REST_CONCURRENCY = 4;

export async function loadDescendants(
  root: OfficialItem,
  loadItem: ItemLoader,
  concurrency = REST_CONCURRENCY,
) {
  const items = new Map<number, OfficialItem>();
  const parents = new Map<number, number>();
  const queue: number[] = [];
  const pending = new Map<number, Promise<{ id: number; item: OfficialItem | null }>>();

  function enqueue(parent: OfficialItem) {
    for (const id of parent.kids ?? []) {
      if (id === root.id || parents.has(id)) throw new Error("Duplicate comment in official tree");
      parents.set(id, parent.id);
      queue.push(id);
    }
  }

  // Start children as soon as their parent arrives. Rendering still follows
  // each parent's ranked kids array, independent of network completion order.
  enqueue(root);
  let cursor = 0;
  while (cursor < queue.length || pending.size > 0) {
    while (cursor < queue.length && pending.size < concurrency) {
      const id = queue[cursor++];
      if (id !== undefined)
        pending.set(
          id,
          loadItem(id).then((item) => ({ id, item })),
        );
    }
    const { id, item } = await Promise.race(pending.values());
    pending.delete(id);
    if (!item || item.id !== id || item.type !== "comment" || item.parent !== parents.get(id)) {
      throw new Error("Official comment tree is incomplete");
    }
    items.set(id, item);
    enqueue(item);
  }
  return items;
}
