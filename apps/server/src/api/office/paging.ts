import { decodeCursor, pageOf } from "@pureportal/api";
import * as z from "zod";

const keyCursor = z.object({ key: z.string() });
const NEWEST_FIRST = 9_999_999_999_999;

export function keyedPage<T>(items: T[], keyOf: (item: T) => string, input: { cursor?: string | undefined; limit: number }) {
  const after = decodeCursor(input.cursor, keyCursor)?.key;
  const sorted = items
    .map((item) => ({ item, key: keyOf(item) }))
    .sort((left, right) => (left.key < right.key ? -1 : left.key > right.key ? 1 : 0));
  const remaining = after === undefined ? sorted : sorted.filter((entry) => entry.key > after);
  const result = pageOf(remaining.slice(0, input.limit + 1), input.limit, (last) => ({ key: last.key }));
  return { items: result.items.map((entry) => entry.item), nextCursor: result.nextCursor };
}

export function newestFirst(timestamp: string): string {
  return String(NEWEST_FIRST - Date.parse(timestamp)).padStart(13, "0");
}

export function sortableName(name: string): string {
  return name.toLocaleLowerCase("en");
}
