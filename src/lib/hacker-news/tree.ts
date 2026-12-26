import type { OfficialItem } from "./codec";

type ItemLoader = (itemId: number) => Promise<OfficialItem | null>;

export async function loadDescendants(root: OfficialItem, loadItem: ItemLoader, batchSize: number) {
  const itemsById = new Map<number, OfficialItem>();
  const missingIds: number[] = [];
  const parents = new Map<number, number>();
  const queue: number[] = [];

  function enqueue(parent: OfficialItem) {
    for (const id of parent.kids ?? []) {
      if (id === root.id || parents.has(id)) throw new Error("Duplicate comment in official tree");
      parents.set(id, parent.id);
      queue.push(id);
    }
  }

  enqueue(root);

  let cursor = 0;
  while (cursor < queue.length) {
    const batch = queue.slice(cursor, cursor + batchSize);
    cursor += batch.length;
    const items = await Promise.all(batch.map(loadItem));

    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      if (
        item === undefined ||
        item === null ||
        item.id !== batch[index] ||
        item.type !== "comment" ||
        item.parent !== parents.get(item.id)
      ) {
        const missingId = batch[index];
        if (missingId !== undefined) missingIds.push(missingId);

        continue;
      }

      itemsById.set(item.id, item);
      enqueue(item);
    }
  }

  return { items: itemsById, missingIds };
}
