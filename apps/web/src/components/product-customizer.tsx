"use client";

import { useState } from "react";
import { useCart } from "@/components/cart-context";
import { Icon } from "@/components/icon";
import { formatVnd, priceFor, toppings, type CatalogProduct } from "@/lib/catalog";

const sugarOptions = [0, 30, 50, 70, 100];
const iceOptions = ["Không đá", "Ít đá", "Vừa", "Nhiều đá"];

export function ProductCustomizer({ product }: { product: CatalogProduct }) {
  const fixedPrice = "fixedPrice" in product && typeof product.fixedPrice === "number";
  const [size, setSize] = useState<"M" | "L">("M");
  const [sugar, setSugar] = useState(100);
  const [ice, setIce] = useState("Vừa");
  const [selectedToppings, setSelectedToppings] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const { addItem } = useCart();

  const selectedToppingPrice = toppings
    .filter((topping) => selectedToppings.includes(topping.slug))
    .reduce((sum, topping) => sum + topping.priceVnd, 0);
  const totalPrice = priceFor(product, size) + selectedToppingPrice;

  function toggleTopping(slug: string) {
    setSelectedToppings((current) =>
      current.includes(slug) ? current.filter((item) => item !== slug) : [...current, slug],
    );
  }

  return (
    <section className="customizer" aria-labelledby="customizer-heading">
      <h2 id="customizer-heading">Pha ly theo gu của bạn</h2>
      {!fixedPrice && (
        <fieldset className="customizer__group">
          <legend>Chọn kích cỡ</legend>
          <div className="choice-row">
            {(["M", "L"] as const).map((value) => (
              <button
                key={value}
                className={`choice-card${size === value ? " is-selected" : ""}`}
                type="button"
                aria-pressed={size === value}
                onClick={() => setSize(value)}
              >
                <span>Size {value}</span>
                <small>{formatVnd(priceFor(product, value))}</small>
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <fieldset className="customizer__group">
        <legend>Độ ngọt <span>{sugar}%</span></legend>
        <div className="choice-pills">
          {sugarOptions.map((value) => (
            <button
              className={sugar === value ? "is-selected" : ""}
              key={value}
              type="button"
              aria-pressed={sugar === value}
              onClick={() => setSugar(value)}
            >
              {value}%
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="customizer__group">
        <legend>Lượng đá</legend>
        <div className="choice-pills choice-pills--wrap">
          {iceOptions.map((value) => (
            <button
              className={ice === value ? "is-selected" : ""}
              key={value}
              type="button"
              aria-pressed={ice === value}
              onClick={() => setIce(value)}
            >
              {value}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="customizer__group">
        <legend>Topping thêm <span>Chọn nhiều</span></legend>
        <div className="topping-list">
          {toppings.map((topping) => {
            const checked = selectedToppings.includes(topping.slug);
            return (
              <label className={`topping-option${checked ? " is-selected" : ""}`} key={topping.slug}>
                <input type="checkbox" checked={checked} onChange={() => toggleTopping(topping.slug)} />
                <span className="topping-option__check" aria-hidden="true">{checked ? "✓" : ""}</span>
                <span>{topping.name}</span>
                <strong>+{formatVnd(topping.priceVnd)}</strong>
              </label>
            );
          })}
        </div>
      </fieldset>

      <label className="customizer__note">
        Gửi lời nhắn cho nhà Vua <span>(không bắt buộc)</span>
        <textarea
          value={note}
          maxLength={180}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Ví dụ: cho thêm sốt đường đen nhé..."
          rows={2}
        />
      </label>

      <button
        className="button button--primary customizer__submit"
        type="button"
        onClick={() =>
          addItem({
            slug: product.slug,
            size: fixedPrice ? null : size,
            sugarPercent: sugar,
            iceLevel: ice,
            toppingSlugs: selectedToppings,
            note,
          })
        }
      >
        <span><Icon name="bag" size={19} /> Thêm vào giỏ</span>
        <strong>{formatVnd(totalPrice)}</strong>
      </button>
      <p className="customizer__allergy">Dị ứng hoặc cần điều chỉnh thành phần? Vui lòng liên hệ cửa hàng để được xác nhận trước khi đặt.</p>
    </section>
  );
}
