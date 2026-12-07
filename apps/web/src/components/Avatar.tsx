import { useState } from "react";
import type { UserSummary } from "@universe/shared";
import { fileUrl } from "../services/feed";
export default function Avatar({ user }: { user: UserSummary }) {
  const [failed, setFailed] = useState<string | null>(null);
  return user.avatarUrl && failed !== user.avatarUrl ? <img className="uv-avatar" src={fileUrl(user.avatarUrl)} alt="" onError={() => setFailed(user.avatarUrl)} /> : <span className="uv-avatar" aria-hidden="true" />;
}
