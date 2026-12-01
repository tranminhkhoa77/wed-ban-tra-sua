import { IceLevel } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { AppError } from "../errors";
import { asyncHandler } from "../middleware/async-handler";
import { authenticate } from "../middleware/auth";
import { requireCsrf } from "../middleware/csrf";
import { prisma } from "../prisma";
import { basePriceFor, lineTotalVnd } from "../services/pricing";

const router = Router();
const toppingIdsSchema = z
  .array(z.string().min(1))
  .max(5)
  .refine((ids) => new Set(ids).size === ids.length, "Không thể chọn topping trùng nhau.");
const cartInclude = {
  items: {
    orderBy: { createdAt: "asc" as const },
    include: {
      product: { include: { sizes: true, category: true } },
      productSize: true,
      toppings: { include: { topping: true } },
    },
  },
};

async function getOrCreateCart(userId: string) {
  return prisma.cart.upsert({
    where: { userId },
    create: { userId },
    update: {},
  });
}

async function getCartSummary(userId: string) {
  const cart = await getOrCreateCart(userId);
  const fullCart = await prisma.cart.findUniqueOrThrow({
    where: { id: cart.id },
    include: cartInclude,
  });
  const items = fullCart.items.map((item) => {
    const toppingPrices = item.toppings.map((entry) =>
      entry.topping.isActive ? entry.topping.priceVnd : entry.priceSnapshotVnd,
    );
    const unitPriceVnd =
      basePriceFor(item.product, item.sizeCode) + toppingPrices.reduce((sum, price) => sum + price, 0);
    return {
      ...item,
      unitPriceVnd,
      lineTotalVnd: lineTotalVnd(unitPriceVnd, [], item.quantity),
    };
  });
  return {
    id: fullCart.id,
    items,
    subtotalVnd: items.reduce((sum, item) => sum + item.lineTotalVnd, 0),
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
  };
}

router.use(authenticate, requireCsrf);

router.get(
  "/",
  asyncHandler(async (request, response) => {
    response.json({ cart: await getCartSummary(request.auth!.userId) });
  }),
);

router.post(
  "/items",
  asyncHandler(async (request, response) => {
    const input = z
      .object({
        productId: z.string().min(1),
        sizeCode: z.enum(["M", "L"]).optional(),
        sugarPercent: z.union([z.literal(0), z.literal(30), z.literal(50), z.literal(70), z.literal(100)]).default(100),
        iceLevel: z.nativeEnum(IceLevel).default(IceLevel.REGULAR),
        toppingIds: toppingIdsSchema.default([]),
        quantity: z.number().int().min(1).max(20).default(1),
        note: z.string().trim().max(200).default(""),
      })
      .parse(request.body);

    const product = await prisma.product.findFirst({
      where: { id: input.productId, isAvailable: true },
      include: { sizes: true },
    });
    if (!product) throw new AppError(404, "PRODUCT_NOT_AVAILABLE", "Món này hiện không có sẵn.");
    basePriceFor(product, input.sizeCode);
    const selectedSize = input.sizeCode
      ? product.sizes.find((size) => size.code === input.sizeCode)
      : undefined;

    const toppings = input.toppingIds.length
      ? await prisma.topping.findMany({
          where: { id: { in: input.toppingIds }, isActive: true },
          select: { id: true, name: true, priceVnd: true },
        })
      : [];
    if (toppings.length !== input.toppingIds.length) {
      throw new AppError(400, "INVALID_TOPPING", "Một hoặc nhiều topping không còn khả dụng.");
    }

    const cart = await getOrCreateCart(request.auth!.userId);
    await prisma.cartItem.create({
      data: {
        cartId: cart.id,
        productId: product.id,
        productSizeId:
          selectedSize?.id ?? null,
        sizeCode: input.sizeCode ?? null,
        sugarPercent: input.sugarPercent,
        iceLevel: input.iceLevel,
        quantity: input.quantity,
        note: input.note,
        toppings: {
          create: toppings.map((topping) => ({
            toppingId: topping.id,
            nameSnapshot: topping.name,
            priceSnapshotVnd: topping.priceVnd,
          })),
        },
      },
    });
    response.status(201).json({ cart: await getCartSummary(request.auth!.userId) });
  }),
);

router.patch(
  "/items/:itemId",
  asyncHandler(async (request, response) => {
    const { itemId } = z.object({ itemId: z.string().min(1) }).parse(request.params);
    const { quantity } = z.object({ quantity: z.number().int().min(1).max(20) }).parse(request.body);
    const cart = await getOrCreateCart(request.auth!.userId);
    const result = await prisma.cartItem.updateMany({
      where: { id: itemId, cartId: cart.id },
      data: { quantity },
    });
    if (result.count !== 1) throw new AppError(404, "CART_ITEM_NOT_FOUND", "Không tìm thấy món trong giỏ.");
    response.json({ cart: await getCartSummary(request.auth!.userId) });
  }),
);

router.delete(
  "/items/:itemId",
  asyncHandler(async (request, response) => {
    const { itemId } = z.object({ itemId: z.string().min(1) }).parse(request.params);
    const cart = await getOrCreateCart(request.auth!.userId);
    const result = await prisma.cartItem.deleteMany({ where: { id: itemId, cartId: cart.id } });
    if (result.count !== 1) throw new AppError(404, "CART_ITEM_NOT_FOUND", "Không tìm thấy món trong giỏ.");
    response.json({ cart: await getCartSummary(request.auth!.userId) });
  }),
);

router.delete(
  "/",
  asyncHandler(async (request, response) => {
    const cart = await getOrCreateCart(request.auth!.userId);
    await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
    response.json({ cart: await getCartSummary(request.auth!.userId) });
  }),
);

export default router;
