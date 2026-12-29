/**
 * @module aircraft-setup/use-svg-text
 * @description The markup of a bundled SVG file, for a picture that is drawn
 * inline because part of it changes.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";

/** The file's text; null until it loads, when it cannot be read, or without a `url`. */
export function useSvgText(url: string | null): string | null {
  const [svg, setSvg] = useState<{ url: string; text: string } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    fetch(url)
      .then((r) => (r.ok ? r.text() : null))
      .then((text) => {
        if (live && text) setSvg({ url, text });
      })
      .catch(() => {
        // The caller shows what it has without the markup.
      });
    return () => {
      live = false;
    };
  }, [url]);
  return svg?.url === url ? svg.text : null;
}
