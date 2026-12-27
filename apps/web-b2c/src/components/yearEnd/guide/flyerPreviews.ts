declare const __HOLIDAY_PREVIEWS__: Record<string, string>;

export const flyerPreviews: Record<string, string> =
  typeof __HOLIDAY_PREVIEWS__ === "undefined" ? {} : __HOLIDAY_PREVIEWS__;

// A network or decoding failure on a selected WebP does not retry src by itself.
export function retryFlyer({ currentTarget: image }: { currentTarget: HTMLImageElement }) {
  if (image.srcset && image.currentSrc.includes("/tarjetas/")) image.removeAttribute("srcset");
}

// Same breakpoints, max width, gutters and column gaps as .hw-grid.
export const cardSizes = "(max-width: 456px) calc(100vw - 36px), (max-width: 720px) 420px, " +
  "(max-width: 960px) calc((100vw - 76px) / 2), (max-width: 1356px) calc((100vw - 152px) / 3), 402px";
