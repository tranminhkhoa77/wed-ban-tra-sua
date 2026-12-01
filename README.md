# Minh Khoa Vua Trà Sữa

Nền tảng đặt trà sữa và quản lý giao hàng cho thương hiệu **Minh Khoa Vua Trà Sữa**, Quận 12, TP. Hồ Chí Minh.

> **GĐ1 — Nền móng:** kiến trúc, ERD, nhận diện SVG, design tokens, PostgreSQL/Prisma, seed 50 món + 12 topping và ảnh SVG dự phòng có thể thay bằng ảnh WebP.
>
> **GĐ2 — Backend:** Express + Prisma API, xác thực JWT/OTP/Google, catalog, địa chỉ, giỏ hàng, tạo và hủy đơn; tài liệu OpenAPI tại `/api/docs`.
>
> **GĐ4 — Khách hàng:** đăng ký/xác minh email, đăng nhập, tài khoản, lịch sử đơn và checkout đến lấy.
>
> **GĐ5 — Thanh toán:** COD và checkout PayOS/VietQR, VNPAY, MoMo; xác nhận chỉ qua webhook/IPN đã kiểm tra chữ ký, ghi nhận giao dịch idempotent và tự hủy đơn chưa thanh toán sau 15 phút.
>
> **GĐ6 — Giao hàng:** đăng ký/duyệt shipper, mã hóa hồ sơ nhạy cảm, bật/tắt nhận đơn, gửi GPS, offer đơn 30 giây, cập nhật tiến trình, xác nhận OTP/COD và trang theo dõi của khách.
>
> **GĐ7 — Vận hành Admin:** dashboard doanh thu/đơn, bảng đơn hàng, KDS, ẩn/mở bán món và topping, duyệt shipper, gán đơn, công nợ COD và sổ phiếu hoàn tiền.

## Yêu cầu

- Node.js 20.19+ (hoặc 22.12+ / 24+)
- Docker Desktop (để chạy PostgreSQL cục bộ)
- npm

## Khởi chạy dữ liệu nền

```powershell
Copy-Item .env.example .env
docker compose up -d postgres mailpit
npm install
npx prisma generate
npx prisma db push
npm run db:seed
npm run images:generate
```

Sau đó mở hai terminal riêng:

```powershell
# Terminal 1: API
npm run dev:api
```

```powershell
# Terminal 2: website
npm run dev:web
```

API chạy tại `http://localhost:3001`; Mailpit xem OTP/email thử nghiệm tại `http://localhost:8025`. `.env` dùng cấu hình local mặc định trong `.env.example`. Seed tạo ba tài khoản demo local (admin/shipper/customer) khi `SEED_DEMO_USERS=true`; mật khẩu demo chỉ dành cho máy phát triển. Đặt `NODE_ENV=production`, `SEED_DEMO_USERS=false` và cấu hình secret riêng trước khi triển khai. Thông tin địa chỉ, hotline, Zalo, fanpage và tọa độ cửa hàng đang là placeholder; hãy thay bằng thông tin đã xác minh trước khi nhận giao hàng.

API v1 gồm auth (email OTP, Google ID token, JWT cookie/refresh rotation), products/categories/toppings, addresses, cart, orders, payments, shipping quote/tracking, shipper, `/users/me` và `/admin/*`. Mở `/api/docs` để xem API. Checkout hỗ trợ đến lấy hoặc giao hàng; để bật giao hàng, phải điền tọa độ cửa hàng thật vào `STORE_LATITUDE`/`STORE_LONGITUDE`, cấu hình `DELIVERY_MAX_KM`, và đặt `SHIPPER_PII_ENCRYPTION_KEY` là chuỗi bí mật ngẫu nhiên dài tối thiểu 32 ký tự. Địa chỉ giao phải có tọa độ; nếu chưa cấu hình, API chủ động từ chối tạo quote/đơn giao hàng. Hồ sơ shipper nhận URL ảnh HTTPS (chưa có upload ảnh riêng tư), GPS gửi khi ứng dụng đang mở, cập nhật đơn dùng polling; Web Push/Socket.IO và bản đồ realtime chưa được bật.

Đăng nhập tài khoản demo Admin được seed bằng `SEED_ADMIN_EMAIL` và `SEED_ADMIN_PASSWORD` trong `.env` khi `SEED_DEMO_USERS=true`, rồi vào `http://localhost:3000/admin` (hoặc chọn **Mở Admin** ở trang Tài khoản). Không dùng mật khẩu demo khi triển khai.

Checkout đến lấy hỗ trợ COD hoặc thanh toán online; để bật cổng thật/sandbox, điền thông tin merchant vào `.env` (không commit hoặc gửi khóa bí mật qua chat) và đặt `PUBLIC_API_URL` thành origin HTTPS của API, ví dụ `https://api.example.com` (không thêm `/api/v1`).

Webhook cần được khai báo tại merchant:

- PayOS: `${PUBLIC_API_URL}/api/v1/payments/webhooks/payos`
- VNPAY IPN: `${PUBLIC_API_URL}/api/v1/payments/webhooks/vnpay`
- MoMo IPN: `${PUBLIC_API_URL}/api/v1/payments/webhooks/momo`

VNPAY và MoMo mặc định trỏ sandbox. PayOS dùng API URL chính thức mặc định; chỉ điền bộ khóa đúng môi trường merchant. Trang redirect của cổng không xác nhận giao dịch: máy chủ chỉ chuyển đơn sang đã xác nhận sau khi nhận webhook/IPN hợp lệ, khớp mã đơn và số tiền. Không lưu số thẻ/CVV. Admin tạo phiếu hoàn tiền và ghi nhận mã tham chiếu sau khi thao tác tại cổng; hệ thống chưa gọi API hoàn tiền của PayOS/VNPAY/MoMo. Giao hàng chưa bật khi chưa cấu hình tọa độ cửa hàng.

Seed có thể chạy lặp lại: danh mục, món, size và topping được upsert theo slug. Giá trong dữ liệu là VNĐ. Combo/ hộp quà dùng giá cố định vì không có size đồ uống; các món nước có size M/L.

## Cấu trúc hiện tại và đích đến

```text
apps/
  web/                 Next.js + TypeScript + Tailwind (website khách và PWA shipper)
    public/brand/      Logo SVG
    src/app/           Website khách, xác thực, giỏ hàng, checkout, tracking, shipper, Admin
  api/                 Express + Zod + Prisma + Swagger
  shipper/             PWA shipper (GĐ6+)
prisma/
  schema.prisma        Catalog, identity, cart, address, order, payment and refund ledger
  catalog.json         Nguồn dữ liệu catalog, prompts ảnh được sinh thống nhất
  seed.ts              Seed PostgreSQL idempotent
public/images/
  apps/web/public/images/products/ 3 ảnh SVG dự phòng / món; thay bằng WebP cùng slug
  apps/web/public/images/product-image-map.json
scripts/
  generate-product-art.mjs
docs/
  architecture.md      Kiến trúc, ERD, trạng thái và quyết định nền tảng
```

## Hình ảnh sản phẩm

```powershell
npm run images:generate
```

Lệnh tạo 150 SVG (ảnh chính, cận cảnh, lifestyle) trong `apps/web/public/images/products/`, mapping prompt `apps/web/public/images/product-image-map.json` và mapping đường dẫn dùng bởi giao diện `apps/web/public/images/product-image-sources.json`. SVG dự phòng tự tạo theo màu danh mục, nên không có ô ảnh trống. Các ảnh này là hình minh họa thương hiệu, không phải ảnh chụp sản phẩm thực tế. Khi có WebP thật, đặt đúng đường dẫn `.webp` theo mapping rồi đổi `preferred` thành `webp` trong `product-image-sources.json`; nếu file thiếu, UI tự quay về SVG. Next.js tự tạo `srcset` kích thước phù hợp cho WebP; ảnh SVG fallback được phục vụ trực tiếp.

## Triển khai production bằng Docker

Compose production dùng PostgreSQL riêng có volume bền vững, migrate/seed trước khi API khởi động, và chạy API + website dưới user không phải root. PostgreSQL không publish ra host; web/API chỉ bind vào loopback để reverse proxy HTTPS trên host có thể kết nối.

```powershell
Copy-Item .env.production.example .env.production
Copy-Item .env.api.production.example .env.api.production
# Sửa cả hai file: domain thật, mật khẩu DB mạnh, JWT/OTP/PII secrets, SMTP, tọa độ cửa hàng.
docker compose --env-file .env.production -f docker-compose.prod.yml config --quiet
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
docker compose --env-file .env.production -f docker-compose.prod.yml ps
docker compose --env-file .env.production -f docker-compose.prod.yml logs --tail 100 migrate api web
```

Tạo mật khẩu PostgreSQL bằng chuỗi ngẫu nhiên URL-safe (chỉ chữ/số/`_`/`-`) vì mật khẩu được đưa vào `DATABASE_URL`. Cấu hình reverse proxy/TLS để chuyển `store.example.com` tới `127.0.0.1:3000` và `api.example.com` tới `127.0.0.1:3001`; bật HTTPS trước khi cấu hình callback thanh toán. `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_API_URL`, `CORS_ORIGIN`, `PUBLIC_API_URL` và URL redirect phải khớp domain triển khai. Không dùng domain ví dụ hoặc demo trong production.

Production seed tạo catalog nhưng cố ý không tạo tài khoản demo. Sau khi stack healthy, tạo Admin đầu tiên một lần bằng PowerShell (đổi email/tên; password nhập ẩn và không ghi vào command history):

```powershell
$env:BOOTSTRAP_ADMIN_EMAIL = "admin@your-real-domain.com"
$env:BOOTSTRAP_ADMIN_NAME = "Quản trị Minh Khoa"
$securePassword = Read-Host "Nhập mật khẩu Admin (tối thiểu 20 ký tự)" -AsSecureString
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
  $env:BOOTSTRAP_ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
  docker compose --env-file .env.production -f docker-compose.prod.yml exec -T -e BOOTSTRAP_ADMIN_EMAIL -e BOOTSTRAP_ADMIN_NAME -e BOOTSTRAP_ADMIN_PASSWORD api npm run admin:bootstrap
} finally {
  Remove-Item Env:\BOOTSTRAP_ADMIN_PASSWORD -ErrorAction SilentlyContinue
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
}
```

`admin:bootstrap` từ chối chạy nếu đã có Admin hoặc email đã thuộc tài khoản khác. Sau đó đăng nhập tại `/admin`, lưu thông tin trong secret manager và không bật `SEED_DEMO_USERS`.

Sao lưu/khôi phục PostgreSQL, giám sát, HTTPS, SMTP giao dịch và cấu hình webhook/IPN cần được vận hành riêng:

```powershell
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T postgres pg_dump -U postgres minh_khoa_vua_tra_sua > backup.sql
```

Mã hóa backup và chuyển sang nơi lưu trữ riêng; kiểm thử restore định kỳ. Compose này chưa tự cấu hình reverse proxy/TLS, backup định kỳ, Sentry, push notification hoặc API hoàn tiền của cổng thanh toán. Trên DB production đã tồn tại từ `db push`, không chạy migration baseline một cách mù quáng; cần đối chiếu schema và baseline migration theo quy trình DBA trước khi chuyển sang `migrate deploy`.

## Tài liệu nền

- [Kiến trúc, ERD và các quyết định thiết kế](docs/architecture.md)
- [Logo SVG](apps/web/public/brand/logo.svg)
- [Design tokens](apps/web/src/app/design-tokens.css)
- [Catalog 50 món và 12 topping](prisma/catalog.json)
- API: `/health`, `/api/docs`, `/api/openapi.json`
- Website khách: `npm run dev:web` (http://localhost:3000); build bằng `npm run build:web`
- Khi triển khai, đặt `NEXT_PUBLIC_SITE_URL` thành domain HTTPS chính thức để sitemap/robots dùng URL chuẩn; thay các thông tin cửa hàng dạng `[SĐT]`, `[LINK]`, `[SỐ NHÀ, ĐƯỜNG, PHƯỜNG]` trước khi ra mắt.

## Trạng thái giai đoạn

GĐ3–7 có website khách, checkout đến lấy/giao, nền tảng shipper và trang Admin tại `/admin`. GĐ7 hiện bao gồm dashboard, quản lý trạng thái đơn/KDS, ẩn-mở bán món/topping, duyệt shipper, điều phối shipper, đối soát COD và phiếu hoàn tiền. Hoàn tiền phải thực hiện ở cổng thanh toán trước rồi mới ghi nhận; giao hàng cần tọa độ cửa hàng/địa chỉ thật và khóa mã hóa riêng. Chưa có CRUD đầy đủ khách/voucher/giá, upload ảnh riêng tư, Web Push/Socket.IO, bản đồ realtime, xuất Excel/PDF hoặc API hoàn tiền tự động. GĐ8 bổ sung Docker production, migration PostgreSQL, bootstrap Admin, kiểm thử/build và checklist ra mắt; cần hoàn tất cấu hình hạ tầng/đối tác thật trước khi nhận khách.
