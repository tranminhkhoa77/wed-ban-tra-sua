import type { Metadata } from "next";
import { CatalogBrowser } from "@/components/catalog-browser";
import { categories, products } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "Thực đơn trà sữa & trà trái cây",
  description: "Xem menu 50 món trà sữa, trà trái cây, cà phê và combo tại Minh Khoa Vua Trà Sữa, Quận 12.",
};

export default async function MenuPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; tag?: string }>;
}) {
  const params = await searchParams;
  const category = categories.some((item) => item.slug === params.category) ? params.category : "all";
  const tag = ["Vua Chọn", "Hot", "Mới", "Ít đường"].includes(params.tag ?? "") ? params.tag : "all";

  return (
    <>
      <section className="page-hero page-hero--menu">
        <div className="container page-hero__inner">
          <div>
            <span className="eyebrow">MENU NHÀ VUA · {products.length} MÓN</span>
            <h1>Mỗi ly một <em>niềm vui</em></h1>
            <p>Chọn món hợp gu, tuỳ chỉnh đường đá và topping theo ý bạn.</p>
          </div>
          <div className="page-hero__seal" aria-hidden="true">♛</div>
        </div>
      </section>
      <section className="section menu-page">
        <div className="container">
          <CatalogBrowser initialCategory={category} initialTag={tag} />
        </div>
      </section>
    </>
  );
}
