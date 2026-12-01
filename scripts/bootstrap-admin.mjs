import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";

const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
const fullName = process.env.BOOTSTRAP_ADMIN_NAME?.trim();
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) throw new Error("DATABASE_URL is required.");
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  throw new Error("BOOTSTRAP_ADMIN_EMAIL must be a valid email address.");
}
if (!password || password.length < 20 || password.length > 128) {
  throw new Error("BOOTSTRAP_ADMIN_PASSWORD must contain 20 to 128 characters.");
}
if (!fullName || fullName.length < 2 || fullName.length > 100) {
  throw new Error("BOOTSTRAP_ADMIN_NAME must contain 2 to 100 characters.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});

try {
  const passwordHash = await bcrypt.hash(password, 12);
  const admin = await prisma.$transaction(async (transaction) => {
    const existingAdmin = await transaction.user.findFirst({
      where: { role: UserRole.ADMIN },
      select: { id: true },
    });
    if (existingAdmin) throw new Error("An administrator already exists; bootstrap is one-time.");

    const existingUser = await transaction.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingUser) throw new Error("That email already belongs to an account; bootstrap will not promote it.");

    return transaction.user.create({
      data: {
        email,
        fullName,
        passwordHash,
        role: UserRole.ADMIN,
        termsAcceptedAt: new Date(),
        emailVerifiedAt: new Date(),
      },
      select: { email: true, role: true },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  console.log(`Created the initial ${admin.role.toLowerCase()} account for ${admin.email}.`);
} finally {
  await prisma.$disconnect();
}
