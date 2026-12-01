import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductCard } from "@/components/product-card";
import { ProductCustomizer } from "@/components/product-customizer";
import { ProductGallery } from "@/components/product-gallery";
import { Icon } from "@/components/icon";
import { categories, formatVnd, getProduct, getProductImage, priceFor, products } from "@/lib/catalog";

type ProductPageProps = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return products.map((product) => ({ slug: product.slug }));
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = getProduct(slug);
  if (!product) return { title: "Không tìm thấy món" };
  return {
    title: product.name,
    description: `${product.description} Tuỳ chỉnh size, đường, đá và topping tại Minh Khoa Vua Trà Sữa.`,
    openGraph: {
      title: `${product.name} | Minh Khoa Vua Trà Sữa`,
      description: product.description,
      images: [getProductImage(product.slug).src],
    },
  };
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { slug } = await params;
  const product = getProduct(slug);
  if (!product) notFound();

  const category = categories.find((item) => item.slug === product.category);
  const related = products
    .filter((item) => item.category === product.category && item.slug !== product.slug)
    .slice(0, 4);
  const fixedPrice = "fixedPrice" in product && typeof product.fixedPrice === "number";
  const productSchema = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description,
    image: getProductImage(product.slug).src,
    brand: { "@type": "Brand", name: "Minh Khoa Vua Trà Sữa" },
    offers: {
      "@type": "Offer",
      priceCurrency: "VND",
      price: priceFor(product, "M"),
      availability: "https://schema.org/InStock",
      url: `/menu/${product.slug}`,
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productSchema).replace(/</g, "\\u003c") }}
      />
      <div className="container breadcrumb">
        <Link href="/">Trang chủ</Link><span>/</span><Link href="/menu">Thực đơn</Link><span>/</span><Link href={`/menu?category=${product.category}`}>{category?.name}</Link><span>/</span><strong>{product.name}</strong>
      </div>
      <section className="product-detail">
        <div className="container product-detail__grid">
          <ProductGallery product={product} />
          <div className="product-detail__info">
            <div className="product-detail__eyebrow">
              <span>{category?.name}</span>
              {product.labels.map((label) => <span className="product-badge" key={label}>{label}</span>)}
            </div>
            <h1>{product.name}</h1>
            <div className="product-detail__rating">
              <span className="stars">★★★★★</span>
              <strong>{product.rating.toFixed(1)}</strong>
              <span>· điểm đánh giá tham khảo</span>
            </div>
            <p className="product-detail__description">{product.description}</p>
            <div className="product-detail__facts">
              <span><strong>{product.calories}</strong> kcal <small>ước tính / ly</small></span>
              <span><strong>{formatVnd(priceFor(product))}</strong> <small>giá từ</small></span>
            </div>
            <ProductCustomizer product={product} />
            <div className="product-detail__trust">
              <span>♛ Pha theo yêu cầu</span><span>✦ Topping tuỳ chọn</span><span>♡ Ngọt đá theo gu</span>
            </div>
          </div>
        </div>
      </section>
      {related.length > 0 && (
        <section className="section related-section">
          <div className="container">
            <div className="section-heading section-heading--split">
              <div><span className="eyebrow">CÙNG DANH MỤC</span><h2>Có thể bạn <em>cũng thích</em></h2></div>
              <Link className="text-link" href={`/menu?category=${product.category}`}>Xem thêm <Icon name="arrow" size={17} /></Link>
            </div>
            <div className="product-grid product-grid--featured">
              {related.map((item) => <ProductCard key={item.slug} product={item} />)}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
