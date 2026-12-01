import "dotenv/config";
import { app } from "./app";
import { config } from "./config";
import { prisma } from "./prisma";
import { expirePendingPayments } from "./services/payment-expiration";
import { runDeliveryDispatchCycle } from "./services/delivery-dispatch";

const server = app.listen(config.PORT, () => {
  console.log(`Minh Khoa API đang chạy tại http://localhost:${config.PORT}`);
});

const paymentExpiryTimer = setInterval(() => {
  void expirePendingPayments().catch((error: unknown) => {
    console.error("Không thể xử lý đơn chờ thanh toán hết hạn:", error);
  });
}, 60_000);
paymentExpiryTimer.unref();
const deliveryDispatchTimer = setInterval(() => {
  void runDeliveryDispatchCycle().catch((error: unknown) => {
    console.error("Không thể xử lý phân công giao hàng:", error);
  });
}, 15_000);
deliveryDispatchTimer.unref();
void expirePendingPayments().catch((error: unknown) => {
  console.error("Không thể xử lý đơn chờ thanh toán hết hạn:", error);
});
void runDeliveryDispatchCycle().catch((error: unknown) => {
  console.error("Không thể khởi động phân công giao hàng:", error);
});

async function shutdown(signal: string): Promise<void> {
  console.log(`Nhận ${signal}, đang dừng API...`);
  clearInterval(paymentExpiryTimer);
  clearInterval(deliveryDispatchTimer);
  server.close(async (error) => {
    if (error) {
      console.error("Không thể dừng HTTP server sạch:", error);
      process.exitCode = 1;
    }
    await prisma.$disconnect();
    process.exit();
  });
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
