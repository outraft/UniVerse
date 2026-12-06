/**
 * Cursor pagination, newest first. The cursor is the id of the last item sent:
 * query `id < cursor ORDER BY id DESC LIMIT limit + 1`, then call this. The
 * extra row only tells us whether another page exists.
 */
import type { Page } from "@universe/shared";

export function toPage<Row extends { id: number }>(rows: Row[], limit: number): Page<Row> {
  const items = rows.slice(0, limit);
  return { items, nextCursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null };
}
