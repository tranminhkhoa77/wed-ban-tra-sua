"use client";

import Image, { type ImageProps } from "next/image";
import { useEffect, useState } from "react";
import { getProductImage, type ProductImageView } from "@/lib/catalog";

type ProductImageProps = Omit<ImageProps, "src" | "onError"> & {
  slug: string;
  view?: ProductImageView;
};

export function ProductImage({ slug, view = "main", unoptimized, ...props }: ProductImageProps) {
  const { src: preferredSrc, fallback } = getProductImage(slug, view);
  const [src, setSrc] = useState(preferredSrc);
  const blurDataURL = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12"><rect width="12" height="12" fill="#fff1d2"/></svg>')}`;

  useEffect(() => setSrc(preferredSrc), [preferredSrc]);

  return (
    <Image
      {...props}
      src={src}
      unoptimized={unoptimized ?? src.endsWith(".svg")}
      placeholder="blur"
      blurDataURL={blurDataURL}
      onError={() => {
        if (src !== fallback) setSrc(fallback);
      }}
    />
  );
}
