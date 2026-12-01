import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/async-handler";
import { authenticate } from "../middleware/auth";
import { requireCsrf } from "../middleware/csrf";
import { prisma } from "../prisma";
import { normalizeVietnamesePhone } from "../services/phone";

const router = Router();

router.use(authenticate, requireCsrf);

router.get(
  "/me",
  asyncHandler(async (request, response) => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: request.auth!.userId },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        membershipTier: true,
        emailVerifiedAt: true,
        createdAt: true,
      },
    });
    response.json({
      user: {
        ...user,
        role: user.role.toLowerCase(),
        membershipTier: user.membershipTier.toLowerCase(),
        emailVerified: Boolean(user.emailVerifiedAt),
      },
    });
  }),
);

router.patch(
  "/me",
  asyncHandler(async (request, response) => {
    const input = z
      .object({
        fullName: z.string().trim().min(2).max(100).optional(),
        phone: z.string().trim().min(9).max(20).nullable().optional(),
      })
      .refine((value) => Object.keys(value).length > 0, "Cần cung cấp trường cần cập nhật.")
      .parse(request.body);
    const user = await prisma.user.update({
      where: { id: request.auth!.userId },
      data: {
        ...(input.fullName ? { fullName: input.fullName } : {}),
        ...(input.phone !== undefined
          ? { phone: input.phone === null ? null : normalizeVietnamesePhone(input.phone) }
          : {}),
      },
      select: { id: true, fullName: true, email: true, phone: true, role: true, membershipTier: true },
    });
    response.json({ user });
  }),
);

export default router;
