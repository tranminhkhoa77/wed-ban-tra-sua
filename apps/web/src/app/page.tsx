import Link from "next/link";
import { ProductCard } from "@/components/product-card";
import { ProductImage } from "@/components/product-image";
import { HeroParallax } from "@/components/hero-parallax";
import { ScrollReveal } from "@/components/scroll-reveal";
import { Icon } from "@/components/icon";
import { categories, products } from "@/lib/catalog";

const categoryEmojis = ["🧋", "🍮", "👑", "🍑", "☁️", "🍦", "☕", "🍓", "🎁"];
const bestSellers = products.filter((product) => product.labels.includes("Vua Chọn")).slice(0, 4);
const newArrivals = products.filter((product) => product.labels.includes("Mới")).slice(0, 4);

const localBusiness = {
  "@context": "https://schema.org",
  "@type": "CafeOrCoffeeShop",
  name: "Minh Khoa Vua Trà Sữa",
  description: "Trà sữa và trà trái cây tại Quận 12, TP. Hồ Chí Minh.",
  servesCuisine: ["Trà sữa", "Trà trái cây", "Cà phê"],
  priceRange: "₫25.000 - ₫149.000",
  address: {
    "@type": "PostalAddress",
    addressLocality: "Thành phố Hồ Chí Minh",
    addressRegion: "Quận 12",
    addressCountry: "VN",
  },
  openingHours: "Mo-Su 07:00-22:00",
};

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(localBusiness).replace(/</g, "\\u003c") }}
      />
      <section className="hero">
        <div className="hero__spark hero__spark--one" />
        <div className="hero__spark hero__spark--two" />
        <div className="hero__spark hero__spark--three" />
        <div className="container hero__inner">
          <div className="hero__copy">
            <span className="eyebrow"><Icon name="sparkle" size={16} /> VƯƠNG QUỐC TRÀ SỮA QUẬN 12</span>
            <h1>Ngai vàng của<br /><em>những ly trà sữa</em></h1>
            <p className="hero__brand">MINH KHOA VUA TRÀ SỮA</p>
            <p className="hero__description">
              Một ngụm đậm vị, một ngày thêm vui. Chọn món bạn yêu, nhà Vua pha riêng theo gu của bạn.
            </p>
            <div className="hero__actions">
              <Link className="button button--primary" href="/menu">
                Đặt ngay <Icon name="arrow" size={19} />
              </Link>
              <Link className="button button--quiet" href="#mon-vua-chon">
                Khám phá món Vua Chọn
              </Link>
            </div>
            <div className="hero__trust">
              <span className="hero__trust-icon">♛</span>
              <div><strong>50+ món ngon</strong><small>Chọn vị hợp gu mỗi ngày</small></div>
              <span className="hero__trust-divider" />
              <div><strong>Pha đúng gu</strong><small>Đường, đá, topping tuỳ chọn</small></div>
            </div>
          </div>
          <div className="hero__visual" aria-label="Ly trà sữa Vua Hoàng Kim">
            <div className="hero__halo" />
            <span className="hero__orb hero__orb--one">✦</span>
            <span className="hero__orb hero__orb--two">✧</span>
            <span className="hero__orb hero__orb--three">●</span>
            <HeroParallax className="hero__parallax">
              <div className="hero__image-wrap">
                <ProductImage
                  slug="tra-sua-vua-hoang-kim"
                  view="main"
                  alt="Trà Sữa Vua Hoàng Kim với trân châu hoàng kim và kem cheese"
                  width={580}
                  height={580}
                  priority
                  sizes="(max-width: 760px) 85vw, 48vw"
                />
              </div>
            </HeroParallax>
            <div className="hero__floating-card">
              <span className="hero__floating-icon">♛</span>
              <span><strong>Vua Chọn</strong><small>Hoàng kim béo thơm</small></span>
              <Icon name="star" size={15} />
            </div>
            <div className="hero__scroll-note"><span /> KÉO XUỐNG KHÁM PHÁ</div>
          </div>
        </div>
        <div className="hero__bottom-wave" />
      </section>

      <section className="section category-section" aria-labelledby="category-title">
        <div className="container">
          <div className="section-heading section-heading--center">
            <span className="eyebrow">CHỌN VỊ HÔM NAY</span>
            <h2 id="category-title">Thế giới vị ngon <em>của bạn</em></h2>
            <p>Từ trà sữa cổ điển đến trái cây tươi mát — món nào cũng có một câu chuyện.</p>
          </div>
          <ScrollReveal className="category-grid">
            {categories.map((category, index) => (
              <Link
                className="category-tile"
                href={`/menu?category=${category.slug}`}
                key={category.slug}
                style={{ borderColor: `${category.accent}33` }}
              >
                <span className="category-tile__icon" style={{ backgroundColor: `${category.accent}1a` }}>
                  {categoryEmojis[index]}
                </span>
                <strong>{category.name}</strong>
                <small>{products.filter((product) => product.category === category.slug).length} món</small>
              </Link>
            ))}
          </ScrollReveal>
        </div>
      </section>

      <section className="section best-section" id="mon-vua-chon" aria-labelledby="best-title">
        <div className="container">
          <div className="section-heading section-heading--split">
            <div>
              <span className="eyebrow"><Icon name="sparkle" size={15} /> ĐẶC QUYỀN NHÀ VUA</span>
              <h2 id="best-title">Món <em>Vua Chọn</em></h2>
              <p>Được pha bằng công thức riêng, được các Thần dân yêu thích.</p>
            </div>
            <Link className="text-link" href="/menu?tag=Vua%20Chọn">Xem toàn bộ thực đơn <Icon name="arrow" size={17} /></Link>
          </div>
          <ScrollReveal className="product-grid product-grid--featured">
            {bestSellers.map((product) => <ProductCard key={product.slug} product={product} />)}
          </ScrollReveal>
        </div>
      </section>

      <section className="royal-promo" aria-label="Ưu đãi đặc biệt">
        <div className="container royal-promo__inner">
          <div className="royal-promo__seal">♛<small>ƯU ĐÃI</small></div>
          <div className="royal-promo__copy">
            <span>YẾN TIỆC HOÀNG GIA</span>
            <h2>Rủ hội bạn thân,<br />vui trọn bốn ly ngon</h2>
            <p>Chọn combo nhóm để cùng thưởng thức — khởi điểm chỉ từ 109.000đ.</p>
            <Link className="button button--cream" href="/menu/yen-tiec-hoang-gia">Khám phá Yến Tiệc <Icon name="arrow" size={18} /></Link>
          </div>
          <div className="royal-promo__cups" aria-hidden="true">
            <ProductImage slug="tra-sua-hoang-gia" alt="" width={300} height={300} />
            <ProductImage slug="tra-dao-cam-sa" alt="" width={260} height={260} />
          </div>
          <span className="royal-promo__spark">✦</span>
        </div>
      </section>

      <section className="section new-section" aria-labelledby="new-title">
        <div className="container">
          <div className="section-heading section-heading--split">
            <div>
              <span className="eyebrow">VỪA RA LÒ</span>
              <h2 id="new-title">Vị mới, <em>vui mới</em></h2>
              <p>Thêm một lựa chọn hay ho cho ngày hôm nay của bạn.</p>
            </div>
            <Link className="text-link" href="/menu">Xem thêm món mới <Icon name="arrow" size={17} /></Link>
          </div>
          <ScrollReveal className="product-grid product-grid--featured">
            {newArrivals.map((product) => <ProductCard key={product.slug} product={product} />)}
          </ScrollReveal>
        </div>
      </section>

      <section className="section reviews-section" aria-labelledby="reviews-title">
        <div className="container">
          <div className="section-heading section-heading--center">
            <span className="eyebrow">TIẾNG NÓI THẦN DÂN</span>
            <h2 id="reviews-title">Mỗi ly ngon, <em>một câu chuyện vui</em></h2>
            <p>Chúng mình muốn lắng nghe trải nghiệm thật của bạn.</p>
          </div>
          <div className="reviews-empty">
            <span className="reviews-empty__icon">✦</span>
            <h3>Góc đánh giá đang chờ câu chuyện đầu tiên</h3>
            <p>Đánh giá thật sẽ xuất hiện sau khi Thần dân hoàn tất đơn hàng và chia sẻ cảm nhận.</p>
            <Link className="text-link" href="/menu">Chọn một ly để bắt đầu <Icon name="arrow" size={17} /></Link>
          </div>
        </div>
      </section>

      <section className="craft-section" id="cau-chuyen">
        <div className="container craft-section__inner">
          <div className="craft-section__visual">
            <div className="craft-section__circle">
              <span className="craft-section__stamp">Pha mới<br />mỗi ngày</span>
              <span className="craft-section__cup">🧋</span>
              <span className="craft-section__leaf">✦</span>
            </div>
            <div className="craft-section__mini-card"><span>♛</span><strong>Vị ngon có tâm</strong></div>
          </div>
          <div className="craft-section__copy">
            <span className="eyebrow">CÂU CHUYỆN NHÀ VUA</span>
            <h2>Đằng sau mỗi ly ngon<br />là một <em>chút tận tâm</em></h2>
            <p>Chúng mình tin một ly trà ngon không chỉ nằm ở công thức, mà còn ở sự chăm chút từ lá trà, độ tươi của topping đến cách pha đúng gu từng người.</p>
            <div className="craft-points">
              <div><span>01</span><p><strong>Ủ trà đúng vị</strong><small>Thơm rõ hương trà, cân bằng vị sữa.</small></p></div>
              <div><span>02</span><p><strong>Topping vui miệng</strong><small>Thêm kết cấu thú vị cho từng ngụm.</small></p></div>
              <div><span>03</span><p><strong>Tuỳ chỉnh theo gu</strong><small>Đường, đá, topping — bạn làm chủ.</small></p></div>
            </div>
            <Link className="text-link" href="/menu">Chọn ly của riêng bạn <Icon name="arrow" size={17} /></Link>
          </div>
        </div>
      </section>

      <section className="section member-section" id="uu-dai">
        <div className="container member-card">
          <div className="member-card__content">
            <span className="eyebrow">HỘI THÂN DÂN NHÀ VUA</span>
            <h2>Thêm thân quen,<br /><em>thêm nhiều đặc quyền</em></h2>
            <p>Tích điểm qua mỗi lần ghé thăm, mở khoá các hạng Hiệp Sĩ, Quý Tộc, Hoàng Tử và Vua.</p>
            <Link className="button button--primary" href="/account">Khám phá đặc quyền <Icon name="arrow" size={18} /></Link>
          </div>
          <div className="member-card__tiers" aria-label="Các hạng thành viên">
            {["Hiệp Sĩ", "Quý Tộc", "Hoàng Tử", "Vua"].map((tier, index) => (
              <div className={`tier tier--${index + 1}`} key={tier}><span>{["♞", "♜", "♛", "👑"][index]}</span><strong>{tier}</strong></div>
            ))}
          </div>
          <span className="member-card__glow" />
        </div>
      </section>

      <section className="section store-section" id="cua-hang">
        <div className="container store-section__inner">
          <div className="store-section__copy">
            <span className="eyebrow"><Icon name="pin" size={16} /> GẶP NHAU Ở QUẬN 12</span>
            <h2>Ghé nhà Vua,<br /><em>nhận ly ngon ngay</em></h2>
            <p className="store-address">[Số nhà, đường, phường], Quận 12, TP. Hồ Chí Minh</p>
            <p className="store-hours"><span className="store-open-dot" /> Mở cửa mỗi ngày <strong>7:00 – 22:00</strong></p>
            <div className="store-actions">
              <a className="button button--primary" href="https://maps.google.com/?q=Quan+12+Ho+Chi+Minh" target="_blank" rel="noreferrer">Mở bản đồ <Icon name="arrow" size={18} /></a>
              <span className="store-phone">Hotline: [SĐT]</span>
            </div>
          </div>
          <a className="store-map" href="https://maps.google.com/?q=Quan+12+Ho+Chi+Minh" target="_blank" rel="noreferrer" aria-label="Mở bản đồ Quận 12 trên Google Maps">
            <div className="map-grid" />
            <span className="map-road map-road--one" />
            <span className="map-road map-road--two" />
            <span className="map-road map-road--three" />
            <span className="map-label map-label--one">QUẬN 12</span>
            <span className="map-label map-label--two">TÂN THỚI HIỆP</span>
            <span className="map-pin"><Icon name="pin" size={23} /></span>
            <span className="map-card"><strong>Minh Khoa Vua Trà Sữa</strong><small>Quận 12 · TP. Hồ Chí Minh</small></span>
            <span className="map-caption">Bản đồ khu vực · chạm để mở Google Maps</span>
          </a>
        </div>
      </section>
    </>
  );
}
