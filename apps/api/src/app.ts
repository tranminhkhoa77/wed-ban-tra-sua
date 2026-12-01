import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import { allowedOrigins } from "./config";
import { errorHandler } from "./middleware/error-handler";
import { openApiSpec } from "./openapi";
import addressesRouter from "./routes/addresses";
import adminRouter from "./routes/admin";
import authRouter from "./routes/auth";
import cartRouter from "./routes/cart";
import ordersRouter from "./routes/orders";
import paymentsRouter from "./routes/payments";
import productsRouter, { categoriesRouter, toppingsRouter } from "./routes/products";
import shippingRouter from "./routes/shipping";
import shipperRouter, { shipperAdminRouter } from "./routes/shipper";
import usersRouter from "./routes/users";

export const app = express();

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet());
app.use(
  cors({
    credentials: true,
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
  }),
);
app.use(express.json({ limit: "32kb" }));
app.use(cookieParser());
app.use(
  "/api",
  rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  }),
);

app.get("/health", (_request, response) => {
  response.json({ status: "ok", service: "minh-khoa-vua-tra-sua-api" });
});
app.get("/api/openapi.json", (_request, response) => response.json(openApiSpec));
app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/categories", categoriesRouter);
app.use("/api/v1/toppings", toppingsRouter);
app.use("/api/v1/products", productsRouter);
app.use("/api/v1/cart", cartRouter);
app.use("/api/v1/orders", ordersRouter);
app.use("/api/v1/payments", paymentsRouter);
app.use("/api/v1/shipping", shippingRouter);
app.use("/api/v1/shipper", shipperRouter);
app.use("/api/v1/admin/shipper-applications", shipperAdminRouter);
app.use("/api/v1/addresses", addressesRouter);
app.use("/api/v1/users", usersRouter);
app.use("/api/v1/admin", adminRouter);

app.use((_request, response) => {
  response.status(404).json({
    error: { code: "ROUTE_NOT_FOUND", message: "Không tìm thấy đường dẫn API." },
  });
});
app.use(errorHandler);
