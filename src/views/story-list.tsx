import type { SearchItem } from "~/lib/search";
import { feedItem } from "./story";

// Keep the dense, escaped list in a single Flight string and share its row
// templates with the HTML-only palette endpoint.
export function StoryList({ items, offset }: { items: readonly SearchItem[]; offset: number }) {
  const rows = items.map((item, index) => feedItem(item, index + 1 + offset).value).join("");
  return <div className="feed" dangerouslySetInnerHTML={{ __html: rows }} />;
}
