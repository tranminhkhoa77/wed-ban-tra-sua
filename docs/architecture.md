# Kiến trúc nền tảng

## Định hướng triển khai

Nền tảng được tổ chức thành một hệ thống modular monolith có ranh giới miền rõ ràng trước khi tách dịch vụ. Cách này phù hợp cửa hàng đơn lẻ ở Quận 12: ít vận hành phân tán, giao dịch đơn hàng nhất quán, nhưng vẫn mở đường cho PWA, realtime và tích hợp đối tác.

| Thành phần | Công nghệ đích | Trách nhiệm |
|---|---|---|
| Website khách | Next.js App Router, TypeScript, Tailwind | SEO địa phương, menu, tùy chỉnh món, checkout, theo dõi |
| API | Node.js 20.19+, Express, TypeScript, Zod, Prisma 7 + PostgreSQL adapter, Swagger | Xác thực, nghiệp vụ, phân quyền và REST |
| CSDL | PostgreSQL | Nguồn dữ liệu chuẩn cho đơn, thanh toán, thành viên và vận hành |
| Cache / hàng đợi | Redis | Rate limit, cache, job hết hạn đơn, tác vụ thông báo |
| Realtime | Socket.IO | KDS, điều phối đơn và vị trí shipper |
| PWA | Next.js PWA cho khách và shipper | Cài lên điện thoại, push notification, trải nghiệm mobile |
| Media | WebP/AVIF; CDN Cloudflare R2 hoặc Cloudinary | Ảnh sản phẩm, review và bằng chứng giao hàng |
| Quan sát | Sentry + structured logs | Theo dõi lỗi và tương quan request/order |

### Ranh giới miền

- **Catalog:** Category, Product, ProductSize, Topping, tồn kho và hình ảnh.
- **Identity:** User, Address, ShipperProfile, vai trò, xác minh tài khoản.
- **Ordering:** Cart, Order, OrderItem, OrderStatusLog, voucher và loyalty.
- **Payments:** Payment, PaymentTransaction, Refund, webhook idempotency.
- **Delivery:** Delivery, ShipperLocation, ShipperEarning, CodSettlement.
- **Store operations:** Store, KDS, điều phối, báo cáo, Notification.
- **Growth:** Review, Favorite, referral, group order, membership, chiến dịch.

API và website/shipper/admin cùng dùng hợp đồng REST có version; Socket.IO chỉ phát sự kiện sau khi transaction PostgreSQL đã commit. Webhook thanh toán được xác thực chữ ký và ghi khóa idempotency trước khi cập nhật trạng thái; redirect từ trình duyệt không phải bằng chứng thanh toán.

## Cấu trúc thư mục dự kiến

```text
apps/
  web/                 Website khách + trang admin, Next.js
  api/                 REST API, Express
  shipper/             PWA shipper (có thể bắt đầu như route trong web)
packages/
  contracts/           DTO, schema Zod và event names dùng chung
  ui/                  Design system/component dùng chung
  config/              ESLint, TypeScript và Tailwind dùng chung
prisma/
  schema.prisma
  catalog.json
  seed.ts
public/images/
docs/
```

Admin có thể nằm trong cùng Next.js app nhưng được bảo vệ bằng RBAC. KDS và dispatch là các màn hình riêng trong admin. Tách thành nhiều deployable chỉ khi tải hoặc quyền sở hữu đội ngũ yêu cầu.

## ERD

Sơ đồ thể hiện mô hình đích. Schema Prisma hiện triển khai catalog, identity, cart, order/status log và Payment/PaymentTransaction/Refund. Voucher, membership ledger, delivery, admin/KDS và thông báo sẽ được bổ sung cùng các giai đoạn nghiệp vụ tương ứng.

```mermaid
erDiagram
  USER ||--o{ ADDRESS : owns
  USER ||--o{ CART : has
  CART ||--o{ CART_ITEM : contains
  PRODUCT ||--o{ CART_ITEM : selected
  PRODUCT ||--o{ PRODUCT_SIZE : offered_as
  CATEGORY ||--o{ PRODUCT : groups
  CART_ITEM }o--o{ TOPPING : customized_with
  USER ||--o{ CUSTOMER_ORDER : places
  ADDRESS ||--o{ CUSTOMER_ORDER : delivers_to
  CUSTOMER_ORDER ||--|{ ORDER_ITEM : contains
  PRODUCT ||--o{ ORDER_ITEM : snapshots
  PRODUCT_SIZE ||--o{ ORDER_ITEM : priced_as
  ORDER_ITEM }o--o{ TOPPING : includes
  CUSTOMER_ORDER ||--o{ ORDER_STATUS_LOG : transitions
  CUSTOMER_ORDER ||--o{ PAYMENT : paid_by
  PAYMENT ||--o{ PAYMENT_TRANSACTION : records
  PAYMENT ||--o{ REFUND : refunded_by
  USER ||--o{ VOUCHER_REDEMPTION : redeems
  VOUCHER ||--o{ VOUCHER_REDEMPTION : applied
  USER ||--o{ REVIEW : writes
  PRODUCT ||--o{ REVIEW : receives
  USER ||--o{ FAVORITE : saves
  PRODUCT ||--o{ FAVORITE : saved_as
  USER ||--o{ LOYALTY_POINT : earns
  STORE ||--o{ CUSTOMER_ORDER : fulfills
  USER ||--o| SHIPPER_PROFILE : may_be
  SHIPPER_PROFILE ||--o{ SHIPPER_LOCATION : reports
  CUSTOMER_ORDER ||--o| DELIVERY : assigned
  SHIPPER_PROFILE ||--o{ DELIVERY : delivers
  DELIVERY ||--o{ SHIPPER_EARNING : earns
  SHIPPER_PROFILE ||--o{ COD_SETTLEMENT : settles
  USER ||--o{ NOTIFICATION : receives

  USER {
    string id PK
    string email UK
    string phone UK
    string role
    string membershipTier
  }
  ADDRESS {
    string id PK
    string userId FK
    string ward
    string addressText
    decimal latitude
    decimal longitude
  }
  CATEGORY {
    string id PK
    string slug UK
    string name
    string accent
  }
  PRODUCT {
    string id PK
    string categoryId FK
    string slug UK
    string name
    int calories
    boolean isAvailable
  }
  PRODUCT_SIZE {
    string id PK
    string productId FK
    string code
    int priceVnd
  }
  TOPPING {
    string id PK
    string slug UK
    int priceVnd
    boolean isActive
  }
  CART {
    string id PK
    string userId FK
    datetime updatedAt
  }
  CART_ITEM {
    string id PK
    string cartId FK
    string productId FK
    string sizeCode
    int quantity
    json customization
  }
  CUSTOMER_ORDER {
    string id PK
    string userId FK
    string addressId FK
    string storeId FK
    string status
    int totalVnd
    datetime createdAt
  }
  ORDER_ITEM {
    string id PK
    string orderId FK
    string productId FK
    string productNameSnapshot
    int unitPriceVnd
    int quantity
  }
  ORDER_STATUS_LOG {
    string id PK
    string orderId FK
    string actorUserId FK
    string fromStatus
    string toStatus
    datetime createdAt
  }
  PAYMENT {
    string id PK
    string orderId FK
    string provider
    string providerOrderRef UK
    string status
    int amountVnd
    string checkoutUrl
    datetime expiresAt
    datetime paidAt
  }
  PAYMENT_TRANSACTION {
    string id PK
    string paymentId FK
    string providerEventId
    string eventType
    boolean signatureValid
    int amountVnd
    json payload
    datetime createdAt
  }
  REFUND {
    string id PK
    string paymentId FK
    int amountVnd
    string reason
    string status
    string providerRef
    string requestedById
  }
  VOUCHER {
    string id PK
    string code UK
    datetime startsAt
    datetime endsAt
  }
  VOUCHER_REDEMPTION {
    string id PK
    string voucherId FK
    string userId FK
    string orderId FK
  }
  REVIEW {
    string id PK
    string userId FK
    string productId FK
    int rating
    string imageUrl
  }
  FAVORITE {
    string id PK
    string userId FK
    string productId FK
  }
  LOYALTY_POINT {
    string id PK
    string userId FK
    string orderId FK
    int delta
    string reason
  }
  STORE {
    string id PK
    string name
    string address
    decimal latitude
    decimal longitude
  }
  SHIPPER_PROFILE {
    string id PK
    string userId FK
    string approvalStatus
    string availability
    string vehiclePlate
  }
  SHIPPER_LOCATION {
    string id PK
    string shipperId FK
    decimal latitude
    decimal longitude
    datetime recordedAt
  }
  DELIVERY {
    string id PK
    string orderId FK
    string shipperId FK
    string status
    int codDueVnd
  }
  SHIPPER_EARNING {
    string id PK
    string deliveryId FK
    int amountVnd
    string payoutStatus
  }
  COD_SETTLEMENT {
    string id PK
    string shipperId FK
    int amountVnd
    string status
  }
  NOTIFICATION {
    string id PK
    string userId FK
    string channel
    datetime sentAt
  }
```

`CUSTOMER_ORDER` dùng tên khác `Order` trong sơ đồ để tránh nhầm từ khóa SQL; tên model Prisma có thể là `Order`. Bảng liên kết topping trên cart/order item cần lưu số lượng và snapshot tên/giá tại thời điểm đặt, không chỉ quan hệ many-to-many thuần.

### Index và ràng buộc quan trọng

- Unique: `User.email`, `User.phone`, `Category.slug`, `Product.slug`, `Voucher.code`, `(ProductSize.productId, code)`, `(Favorite.userId, productId)`, provider event/idempotency key.
- Menu: `(Product.categoryId, isAvailable, sortOrder)` và `(Product.isAvailable, startingPriceVnd)`; cân nhắc PostgreSQL `pg_trgm` cho tìm kiếm không dấu/gõ sai sau khi có dữ liệu thực.
- Đơn vận hành: `(Order.status, createdAt)`, `(Order.userId, createdAt)`, `(Delivery.shipperId, status)`.
- Đối soát: `(Payment.provider, status, createdAt)`, `(PaymentTransaction.providerReference)`, `(CodSettlement.shipperId, status, createdAt)`.
- GPS: `(ShipperLocation.shipperId, recordedAt DESC)`; chỉ giữ lịch sử vị trí theo chính sách lưu trữ, không phát vị trí khi shipper offline.
- Tất cả giá lưu số nguyên VNĐ; order item lưu snapshot tên món, size, giá và topping để lịch sử đơn không đổi theo catalog.

## State machine đơn hàng

```mermaid
stateDiagram-v2
  [*] --> PENDING_PAYMENT
  PENDING_PAYMENT --> CONFIRMED: payment confirmed / COD accepted
  PENDING_PAYMENT --> CANCELLED: timeout 15m / customer cancel
  PENDING_PAYMENT --> REFUNDED: payment reversed
  CONFIRMED --> PREPARING: staff
  PREPARING --> READY_FOR_PICKUP: kitchen
  READY_FOR_PICKUP --> SHIPPER_ASSIGNED: dispatcher / auto-assign
  SHIPPER_ASSIGNED --> PICKED_UP: shipper
  PICKED_UP --> IN_DELIVERY: shipper
  IN_DELIVERY --> COMPLETED: delivery OTP/photo verified
  IN_DELIVERY --> DELIVERY_FAILED: shipper selects reason
  DELIVERY_FAILED --> SHIPPER_ASSIGNED: dispatcher reassigns
  CONFIRMED --> CANCELLED: staff with reason
  PREPARING --> CANCELLED: staff with reason
  COMPLETED --> REFUNDED: admin refund (payment state)
```

Mọi transition phải kiểm tra role và trạng thái hiện tại trong transaction, thêm `OrderStatusLog` (actor, thời điểm, lý do), commit rồi mới phát sự kiện realtime. Hoàn tiền là trạng thái tài chính; đơn hoàn tất không bị viết lại thành lịch sử giao hàng đã hủy.

## Design system

- **Thông điệp:** “Ngai vàng của những ly trà sữa”; phương án dự phòng: “Một ngụm đăng quang”, “Vị ngon xứng ngôi Vua”.
- **Màu:** vàng hoàng gia `#F5B82E`, nâu chocolate `#4A2C1A`, kem `#FFF6E9`, cherry `#D7263D`, matcha `#A8D5BA`.
- **Chữ:** Playfair Display cho tiêu đề; Be Vietnam Pro cho nội dung, dấu tiếng Việt rõ và dễ đọc trên màn hình nhỏ.
- **Hình khối:** thẻ bo góc 24px, bóng ấm nhiều lớp, huy hiệu huy hiệu hoàng gia dùng vàng/cherry; tránh phủ vương miện lên mọi thành phần để giữ nét trẻ trung.
- **Logo:** SVG vương miện cách điệu trên ly trà sữa và trân châu; vector dễ dùng trên nền sáng/tối, không phụ thuộc ảnh raster.
- **Accessibility:** tương phản, focus-visible, vùng bấm tối thiểu 44px, hỗ trợ `prefers-reduced-motion`; dark theme qua biến CSS.
- **Mobile:** thiết kế mobile-first; thanh điều hướng dưới đáy sẽ được triển khai ở GĐ3-4.

## Media pipeline

Catalog mỗi món có ba vai trò ảnh: `main`, `detail`, `lifestyle`. SVG fallback và mapping JSON được sinh vào `apps/web/public/images/`, để Next.js phục vụ ảnh ngay cả khi chưa có ảnh thật. Prompt ảnh chính theo mẫu yêu cầu; prompt detail/lifestyle giữ cùng ánh sáng, palette và góc chụp để bộ ảnh đồng nhất. Khi thay ảnh, dùng file `{slug}-{main|detail|lifestyle}.webp`; pipeline tối ưu kích thước, AVIF/srcset, blur placeholder, zoom và CDN sẽ được nối trong frontend.

## Chặng triển khai

1. **GĐ1:** kiến trúc, ERD, design tokens, catalog seed và ảnh dự phòng.
2. **GĐ2:** API, auth, menu, cart, order, validation, Swagger.
3. **GĐ3:** trang chủ, menu, trang chi tiết, SEO và media UX.
4. **GĐ4:** auth khách, giỏ hàng, checkout.
5. **GĐ5:** COD/VietQR và sandbox cổng thanh toán, webhook, hoàn tiền.
6. **GĐ6:** shipper, dispatch, GPS, theo dõi.
7. **GĐ7:** admin, KDS, COD, báo cáo.
8. **GĐ8:** test, tối ưu Lighthouse, container, deploy và checklist ra mắt.

Thông tin shop, khóa tích hợp, bản đồ và chính sách vận hành chưa được xác nhận sẽ để cấu hình qua môi trường, không hard-code giả định vào giao diện hoặc hệ thống thanh toán.

## Backend GĐ2

- REST API chạy ở `/api/v1`; tài liệu OpenAPI ở `/api/docs`, JSON ở `/api/openapi.json`, health ở `/health`.
- Auth dùng bcrypt cost 12, access JWT 15 phút và refresh JWT xoay vòng, refresh token chỉ lưu dạng HMAC hash. Cookie `httpOnly`, `SameSite=Lax`, `Secure` khi production; các mutation có cookie yêu cầu double-submit CSRF token.
- Đăng ký yêu cầu email, số điện thoại VN, mật khẩu mạnh và chấp thuận điều khoản; OTP 6 số được hash, hết hạn sau 10 phút, tối đa 5 lần thử. Mail local gửi vào Mailpit; Google ID token chỉ bật khi có client ID.
- Giá giỏ và đơn được tính lại từ catalog phía server; đơn chụp snapshot tên món, size và topping. COD được xác nhận khi tạo đơn, online ở `PENDING_PAYMENT` để nối cổng thanh toán ở GĐ5.
- Chỉ hỗ trợ lấy tại quán nếu chưa cấu hình tọa độ cửa hàng. Địa chỉ giao cần tọa độ; phí hiện là ước tính khoảng cách đường chim bay, GĐ6 sẽ thay bằng khoảng cách/ETA từ dịch vụ định tuyến và chính sách dispatch thực tế.
- Rate limit API đang dùng bộ nhớ tiến trình; môi trường nhiều instance cần Redis store. OTP/email, Google OAuth và tọa độ chỉ dùng được khi các biến cấu hình tương ứng được thiết lập.
