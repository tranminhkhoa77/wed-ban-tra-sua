import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const catalog = JSON.parse(await readFile(resolve(root, "prisma/catalog.json"), "utf8"));
const webPublicDir = resolve(root, "apps/web/public");
const productsDir = resolve(webPublicDir, "images/products");
const mapPath = resolve(webPublicDir, "images/product-image-map.json");
const xml = (value) =>
  String(value).replace(/[<>&'"]/g, (character) => ({
    "<": "&lt;",
    ">": "&gt;",
    "&": "&amp;",
    "'": "&apos;",
    '"': "&quot;",
  })[character]);

const accents = Object.fromEntries(catalog.categories.map(({ slug, accent }) => [slug, accent]));
const palettes = {
  "tra-sua-truyen-thong": ["#8B5E3C", "#F8E3C8"],
  "tra-sua-dac-biet": ["#A66A3F", "#F7E5CB"],
  "mon-dac-trung-vua": ["#B27A16", "#FFF0BD"],
  "tra-trai-cay": ["#D7263D", "#FFE1D2"],
  "kem-cheese-macchiato": ["#A87534", "#FFF0D0"],
  "da-xay-smoothie": ["#65957A", "#E1F1E4"],
  "ca-phe": ["#4A2C1A", "#E6D0B8"],
  "yogurt-sua-chua": ["#9D689F", "#F4E4F0"],
  "combo-qua-tang": ["#A8791D", "#FFF0BD"],
};

function makeSvg(product, kind, color, pale) {
  const title = xml(product.name);
  const subtitle = xml(kind === "main" ? "NGỌT NGÀO ĐẲNG CẤP VUA" : kind === "detail" ? "HƯƠNG VỊ TUYỂN CHỌN" : "KHOẢNH KHẮC HOÀNG GIA");
  const decorative = kind === "detail"
    ? `<circle cx="150" cy="210" r="13" fill="${color}"/><circle cx="181" cy="225" r="9" fill="${color}"/><circle cx="128" cy="244" r="8" fill="${color}"/>`
    : kind === "lifestyle"
      ? `<path d="M56 362h288l-28 15H84z" fill="#4A2C1A" opacity=".16"/><circle cx="322" cy="105" r="38" fill="#fff" opacity=".33"/>`
      : `<circle cx="122" cy="187" r="9" fill="#fff" opacity=".62"/><circle cx="230" cy="153" r="12" fill="#fff" opacity=".5"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="480" viewBox="0 0 400 480" role="img" aria-labelledby="title desc">
<title id="title">${title}</title><desc id="desc">Hình minh họa ${title} của Minh Khoa Vua Trà Sữa</desc>
<defs><linearGradient id="bg" x2="0" y2="1"><stop stop-color="${pale}"/><stop offset="1" stop-color="#FFF6E9"/></linearGradient><linearGradient id="drink" x2="0" y2="1"><stop stop-color="${pale}" stop-opacity=".85"/><stop offset="1" stop-color="${color}" stop-opacity=".9"/></linearGradient><filter id="shadow" x="-30%" y="-30%" width="160%" height="180%"><feDropShadow dx="0" dy="13" stdDeviation="11" flood-color="#4A2C1A" flood-opacity=".2"/></filter></defs>
<rect width="400" height="480" rx="36" fill="url(#bg)"/><circle cx="200" cy="239" r="137" fill="${color}" opacity=".07"/>
<g filter="url(#shadow)" transform="rotate(-4 200 275)"><path d="M153 98h94l-12-47h-70z" fill="#F5B82E" stroke="#4A2C1A" stroke-width="5" stroke-linejoin="round"/><path d="m166 81 10-19 18 14 15-24 15 24 18-14 10 19z" fill="#F5B82E" stroke="#4A2C1A" stroke-width="4" stroke-linejoin="round"/><path d="M136 132h128l-13 228a19 19 0 0 1-19 18h-64a19 19 0 0 1-19-18z" fill="#fff" fill-opacity=".72" stroke="#4A2C1A" stroke-width="6"/><path d="m143 229 108-3-7 130a12 12 0 0 1-12 11h-59a12 12 0 0 1-12-11z" fill="url(#drink)"/><path d="M190 125 213 77" stroke="#4A2C1A" stroke-width="7" stroke-linecap="round"/><path d="M148 218h101" stroke="#fff" stroke-width="8" opacity=".65"/>${decorative}<g fill="${color}"><circle cx="170" cy="340" r="9"/><circle cx="193" cy="345" r="9"/><circle cx="216" cy="339" r="9"/><circle cx="238" cy="345" r="9"/></g><path d="M150 140v50" stroke="#fff" stroke-width="9" stroke-linecap="round" opacity=".75"/></g>
<text x="200" y="414" text-anchor="middle" fill="#4A2C1A" font-family="Arial,sans-serif" font-size="15" font-weight="700" letter-spacing="2">${subtitle}</text>
<text x="200" y="446" text-anchor="middle" fill="#4A2C1A" font-family="Arial,sans-serif" font-size="13">MINH KHOA VUA TRÀ SỮA</text></svg>`;
}

await mkdir(productsDir, { recursive: true });
const mappings = [];
const imageSources = [];
for (const product of catalog.products) {
  const [mainColor, paleColor] = palettes[product.category] ?? [accents[product.category], "#FFF6E9"];
  const records = {};
  const sourceRecords = {};
  for (const kind of ["main", "detail", "lifestyle"]) {
    const svgPath = `/images/products/${product.slug}-${kind}.svg`;
    const webpPath = `/images/products/${product.slug}-${kind}.webp`;
    await writeFile(resolve(webPublicDir, `.${svgPath}`), makeSvg(product, kind, mainColor, paleColor), "utf8");
    records[kind] = {
      webp: webpPath,
      fallback: svgPath,
      preferred: "fallback",
      prompt: kind === "main"
        ? `professional food photography of ${product.name} bubble tea in a clear plastic cup with ${product.topping}, condensation droplets, soft studio lighting, shallow depth of field, ${product.background} background, 45-degree angle, ultra detailed, 4k`
        : kind === "detail"
          ? `professional macro food photography of ${product.name}, close-up of ${product.topping} texture and creamy tea layers in a clear cup, condensation droplets, soft studio lighting, shallow depth of field, ${product.background} background, 45-degree angle, ultra detailed, 4k`
          : `professional lifestyle food photography of a hand holding ${product.name} bubble tea with ${product.topping} at a welcoming modern cafe, soft studio lighting, shallow depth of field, ${product.background} background, 45-degree angle, ultra detailed, 4k`,
    };
    sourceRecords[kind] = { webp: webpPath, fallback: svgPath, preferred: "fallback" };
  }
  mappings.push({ slug: product.slug, name: product.name, images: records });
  imageSources.push({ slug: product.slug, images: sourceRecords });
}
await writeFile(mapPath, `${JSON.stringify(mappings, null, 2)}\n`, "utf8");
await writeFile(
  resolve(webPublicDir, "images/product-image-sources.json"),
  `${JSON.stringify(imageSources, null, 2)}\n`,
  "utf8",
);
console.log(`Đã tạo ${mappings.length * 3} ảnh SVG dự phòng và mapping tại ${mapPath}`);
