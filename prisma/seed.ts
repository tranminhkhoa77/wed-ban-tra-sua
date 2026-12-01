import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient, ProductPricingType, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import catalog from "./catalog.json";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required to seed the catalog.");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});

function buildImagePrompt(product: (typeof catalog.products)[number]): string {
  return `professional food photography of ${product.name} bubble tea in a clear plastic cup with ${product.topping}, condensation droplets, soft studio lighting, shallow depth of field, ${product.background} background, 45-degree angle, ultra detailed, 4k`;
}

async function main(): Promise<void> {
  for (const [index, category] of catalog.categories.entries()) {
    await prisma.category.upsert({
      where: { slug: category.slug },
      update: { name: category.name, accent: category.accent, sortOrder: index },
      create: { ...category, sortOrder: index },
    });
  }

  for (const [index, item] of catalog.products.entries()) {
    const category = await prisma.category.findUniqueOrThrow({
      where: { slug: item.category },
    });
    const pricingType: ProductPricingType =
      item.pricingType === "FIXED" ? ProductPricingType.FIXED : ProductPricingType.SIZE;
    const productData = {
      name: item.name,
      description: item.description,
      categoryId: category.id,
      pricingType,
      fixedPriceVnd: item.fixedPrice ?? null,
      startingPriceVnd: item.fixedPrice ?? Math.min(item.m, item.l),
      calories: item.calories,
      labels: item.labels,
      rating: new Prisma.Decimal(item.rating),
      imagePath: `/images/products/${item.slug}-main.svg`,
      prompt: buildImagePrompt(item),
      sortOrder: index,
    };

    const product = await prisma.product.upsert({
      where: { slug: item.slug },
      update: productData,
      create: {
        slug: item.slug,
        ...productData,
      },
    });
    if (pricingType === ProductPricingType.SIZE) {
      for (const size of [
        { code: "M", name: "Vừa", priceVnd: item.m },
        { code: "L", name: "Lớn", priceVnd: item.l },
      ]) {
        await prisma.productSize.upsert({
          where: { productId_code: { productId: product.id, code: size.code } },
          update: { name: size.name, priceVnd: size.priceVnd },
          create: { productId: product.id, ...size },
        });
      }
    } else {
      await prisma.productSize.deleteMany({ where: { productId: product.id } });
    }
  }

  for (const topping of catalog.toppings) {
    await prisma.topping.upsert({
      where: { slug: topping.slug },
      update: topping,
      create: topping,
    });
  }

  if (process.env.SEED_DEMO_USERS === "true") {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Demo accounts are disabled in production.");
    }
    const demoUsers = [
      {
        email: process.env.SEED_ADMIN_EMAIL,
        password: process.env.SEED_ADMIN_PASSWORD,
        fullName: "Quản trị Minh Khoa",
        phone: "0900000001",
        role: UserRole.ADMIN,
      },
      {
        email: process.env.SEED_SHIPPER_EMAIL,
        password: process.env.SEED_SHIPPER_PASSWORD,
        fullName: "Tài khoản Shipper mẫu",
        phone: "0900000002",
        role: UserRole.SHIPPER,
      },
      {
        email: process.env.SEED_CUSTOMER_EMAIL,
        password: process.env.SEED_CUSTOMER_PASSWORD,
        fullName: "Thần dân dùng thử",
        phone: "0900000003",
        role: UserRole.CUSTOMER,
      },
    ];
    for (const demoUser of demoUsers) {
      if (!demoUser.email || !demoUser.password || demoUser.password.length < 16) {
        throw new Error("Demo accounts require an email and a password of at least 16 characters.");
      }
      const passwordHash = await bcrypt.hash(demoUser.password, 12);
      await prisma.user.upsert({
        where: { email: demoUser.email.toLowerCase() },
        update: {
          fullName: demoUser.fullName,
          phone: demoUser.phone,
          passwordHash,
          role: demoUser.role,
          isActive: true,
          emailVerifiedAt: new Date(),
        },
        create: {
          fullName: demoUser.fullName,
          email: demoUser.email.toLowerCase(),
          phone: demoUser.phone,
          passwordHash,
          role: demoUser.role,
          termsAcceptedAt: new Date(),
          emailVerifiedAt: new Date(),
        },
      });
    }
  }

  console.log(
    `Đã seed ${catalog.categories.length} danh mục, ${catalog.products.length} món và ${catalog.toppings.length} topping${process.env.SEED_DEMO_USERS === "true" ? ", 3 tài khoản demo" : ""}.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error("Seed dữ liệu thất bại:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
