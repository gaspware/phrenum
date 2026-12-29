import type { MetadataRoute } from "next";

/** Makes Phrenum installable, which iPhone and iPad require before a site may send alerts. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Phrenum", short_name: "Phrenum", start_url: "/", display: "standalone",
    background_color: "#16121f", theme_color: "#16121f",
    // Android's share sheet. The service worker takes the POST; see app/sw.js.
    share_target: {
      action: "/receive", method: "POST", enctype: "multipart/form-data",
      params: { title: "title", text: "text", url: "url", files: [{ name: "images", accept: ["image/*"] }] },
    },
    icons: [
      { src: "/apple-icon.png", sizes: "512x512", type: "image/png" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
