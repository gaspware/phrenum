/** Files as bytes, for downloads, uploads and image previews. */
export const MAX_TRANSFER_BYTES = 10 * 1024 * 1024;

const IMAGES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", avif: "image/avif", ico: "image/x-icon", bmp: "image/bmp",
};

/** The type of a picture that is safe to show. SVG can run scripts, and opens as text instead. */
export const imageType = (path: string) => {
  const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  return Object.hasOwn(IMAGES, extension) ? IMAGES[extension] : undefined;
};
