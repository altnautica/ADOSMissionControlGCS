/**
 * @module nodes/CardPairs
 * @description Cards two abreast where the page is wide enough. Cards that
 * render nothing leave no gap, and an odd last card takes the whole row, so the
 * grid never ends on a hole. Give it cards only; dialogs belong beside it.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";

export function CardPairs({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-3 empty:hidden @min-[900px]:grid-cols-2 [&>*]:min-w-0 @min-[900px]:[&>*:last-child:nth-child(odd)]:col-span-2">
      {children}
    </div>
  );
}
