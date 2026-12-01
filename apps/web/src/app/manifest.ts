import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Minh Khoa Vua Trà Sữa",
    short_name: "Vua Trà Sữa",
    description: "Đặt món ngon nhà Vua — trà sữa và trà trái cây tại Quận 12.",
    start_url: "/",
    display: "standalone",
    background_color: "#fff6e9",
    theme_color: "#f5b82e",
    lang: "vi",
    icons: [{ src: "/brand/logo.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
