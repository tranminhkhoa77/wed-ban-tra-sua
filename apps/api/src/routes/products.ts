import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/async-handler";
import { prisma } from "../prisma";

const router = Router();
export const categoriesRouter = Router();
export const toppingsRouter = Router();

categoriesRouter.get(
  "/",
  asyncHandler(async (_request, response) => {
    const categories = await prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      include: {
        _count: { select: { products: { where: { isAvailable: true } } } },
      },
    });
    response.json({ items: categories });
  }),
);

toppingsRouter.get(
  "/",
  asyncHandler(async (_request, response) => {
    const toppings = await prisma.topping.findMany({
      where: { isActive: true },
      orderBy: [{ priceVnd: "asc" }, { name: "asc" }],
      select: { id: true, slug: true, name: true, priceVnd: true, isVegan: true },
    });
    response.json({ items: toppings });
  }),
);

router.use("/categories", categoriesRouter);
router.use("/toppings", toppingsRouter);

router.get(
  "/",
  asyncHandler(async (request, response) => {
    const query = z
      .object({
        category: z.string().optional(),
        q: z.string().trim().max(100).optional(),
        label: z.string().trim().max(40).optional(),
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(50).default(24),
        sort: z.enum(["popular", "price-asc", "price-desc"]).default("popular"),
      })
      .parse(request.query);
    const where = {
      isAvailable: true,
      ...(query.category ? { category: { slug: query.category } } : {}),
      ...(query.label ? { labels: { has: query.label } } : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q, mode: "insensitive" as const } },
              { description: { contains: query.q, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };
    const orderBy =
      query.sort === "price-asc"
        ? { startingPriceVnd: "asc" as const }
        : query.sort === "price-desc"
          ? { startingPriceVnd: "desc" as const }
          : { sortOrder: "asc" as const };
    const [items, total] = await prisma.$transaction([
      prisma.product.findMany({
        where,
        include: {
          category: { select: { slug: true, name: true, accent: true } },
          sizes: { orderBy: { priceVnd: "asc" } },
        },
        orderBy,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.product.count({ where }),
    ]);
    response.json({
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    });
  }),
);

router.get(
  "/:slug",
  asyncHandler(async (request, response) => {
    const { slug } = z.object({ slug: z.string().min(1).max(120) }).parse(request.params);
    const product = await prisma.product.findFirst({
      where: { slug, isAvailable: true },
      include: {
        category: { select: { slug: true, name: true, accent: true } },
        sizes: { orderBy: { priceVnd: "asc" } },
      },
    });
    if (!product) {
      response.status(404).json({
        error: { code: "PRODUCT_NOT_FOUND", message: "Không tìm thấy món này." },
      });
      return;
    }
    response.json({ product });
  }),
);

export default router;
