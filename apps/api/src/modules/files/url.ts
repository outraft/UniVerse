/** Public path of an uploaded image. */
export function fileUrl(id: string): string;
export function fileUrl(id: string | null): string | null;
export function fileUrl(id: string | null) {
  return id ? `/files/${id}` : null;
}
