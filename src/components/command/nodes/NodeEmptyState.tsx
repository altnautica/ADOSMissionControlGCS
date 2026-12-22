/**
 * @module nodes/NodeEmptyState
 * @description What a node page shows when the node has nothing for it: the
 * hardware is not fitted, or nothing has been read yet.
 * @license GPL-3.0-only
 */

import type { LucideIcon } from "lucide-react";

export function NodeEmptyState({ icon: Icon, title, body }: { icon: LucideIcon; title: string; body?: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
      <Icon size={24} className="mb-3 text-text-tertiary" aria-hidden />
      <h2 className="text-ui font-medium text-text-primary">{title}</h2>
      {body && <p className="mt-1.5 max-w-sm text-xs text-text-tertiary">{body}</p>}
    </div>
  );
}
