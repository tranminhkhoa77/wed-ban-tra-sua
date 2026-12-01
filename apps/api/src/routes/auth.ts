import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { OtpPurpose, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import type { CookieOptions, Response } from "express";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { OAuth2Client } from "google-auth-library";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { z } from "zod";
import { config } from "../config";
import { AppError } from "../errors";
import { asyncHandler } from "../middleware/async-handler";
import { requireCsrf } from "../middleware/csrf";
import { prisma } from "../prisma";
import { sendOtpEmail } from "../services/email";
import { normalizeVietnamesePhone } from "../services/phone";

const router = Router();
const googleClient = new OAuth2Client();
const cookieBase: CookieOptions = {
  httpOnly: true,
  secure: config.NODE_ENV === "production",
  sameSite: "lax",
};
const otpCodeSchema = z.string().regex(/^\d{6}$/, "Mã xác minh gồm 6 chữ số.");
const strongPassword = z
  .string()
  .min(10, "Mật khẩu cần ít nhất 10 ký tự.")
  .max(128, "Mật khẩu không được dài quá 128 ký tự.")
  .regex(/[a-z]/, "Mật khẩu cần có chữ thường.")
  .regex(/[A-Z]/, "Mật khẩu cần có chữ hoa.")
  .regex(/\d/, "Mật khẩu cần có chữ số.")
  .regex(/[^A-Za-z0-9]/, "Mật khẩu cần có ký tự đặc biệt.");
const registerSchema = z
  .object({
    fullName: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
    phone: z.string().trim().min(9).max(20),
    password: strongPassword,
    confirmPassword: z.string(),
    acceptedTerms: z.literal(true, { message: "Bạn cần đồng ý điều khoản." }),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Mật khẩu xác nhận chưa khớp.",
  });
  const dummyPasswordHash = bcrypt.hash("not-a-real-password", 12);

type PublicUser = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: UserRole;
  membershipTier: string;
  emailVerifiedAt: Date | null;
};

function toPublicUser(user: PublicUser) {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    role: user.role.toLowerCase(),
    membershipTier: user.membershipTier.toLowerCase(),
    emailVerified: Boolean(user.emailVerifiedAt),
  };
}

function otpHash(code: string): string {
  return createHmac("sha256", config.OTP_SECRET).update(code).digest("hex");
}

function tokenHash(token: string): string {
  return createHmac("sha256", config.JWT_REFRESH_SECRET).update(token).digest("hex");
}

function cookieOptions(maxAge: number, path = "/"): CookieOptions {
  return { ...cookieBase, path, maxAge };
}

function setSessionMarker(response: Response, maxAge: number): void {
  response.cookie("mk_session", "1", {
    httpOnly: false,
    secure: config.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

function setCsrfCookie(response: Response): string {
  const token = randomBytes(32).toString("hex");
  response.cookie("mk_csrf", token, {
    httpOnly: false,
    secure: config.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
  return token;
}

async function createRefreshToken(userId: string, role: UserRole, rememberMe: boolean) {
  const lifetimeMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 12 * 60 * 60 * 1000;
  const lifetimeSeconds = Math.floor(lifetimeMs / 1000);
  const refreshToken = jwt.sign({ role, jti: randomBytes(16).toString("hex") }, config.JWT_REFRESH_SECRET, {
    subject: userId,
    expiresIn: lifetimeSeconds,
  });
  await prisma.refreshSession.create({
    data: {
      userId,
      tokenHash: tokenHash(refreshToken),
      expiresAt: new Date(Date.now() + lifetimeMs),
    },
  });
  return { refreshToken, lifetimeMs };
}

async function issueSession(
  response: Response,
  user: Pick<PublicUser, "id" | "role">,
  rememberMe: boolean,
) {
  const accessToken = jwt.sign({ role: user.role }, config.JWT_ACCESS_SECRET, {
    subject: user.id,
    expiresIn: "15m",
  });
  const { refreshToken, lifetimeMs } = await createRefreshToken(user.id, user.role, rememberMe);
  response.cookie("mk_access", accessToken, cookieOptions(15 * 60 * 1000));
  response.cookie("mk_refresh", refreshToken, cookieOptions(lifetimeMs, "/api/v1/auth"));
  setSessionMarker(response, lifetimeMs);
  const csrfToken = setCsrfCookie(response);
  return csrfToken;
}

function makeOtp(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

async function saveOtp(userId: string, purpose: OtpPurpose): Promise<string> {
  const code = makeOtp();
  await prisma.emailOtp.create({
    data: {
      userId,
      purpose,
      codeHash: otpHash(code),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    },
  });
  return code;
}

async function verifyOtp(
  email: string,
  purpose: OtpPurpose,
  code: string,
): Promise<{ userId: string } | { error: "INVALID" | "EXPIRED" | "LOCKED" | "NOT_FOUND" }> {
  return prisma.$transaction(async (transaction) => {
    const user = await transaction.user.findUnique({ where: { email }, select: { id: true } });
    if (!user) return { error: "NOT_FOUND" };

    const otp = await transaction.emailOtp.findFirst({
      where: { userId: user.id, purpose, consumedAt: null },
      orderBy: { createdAt: "desc" },
    });
    if (!otp) return { error: "INVALID" };
    if (otp.attempts >= 5) return { error: "LOCKED" };
    if (otp.expiresAt <= new Date()) return { error: "EXPIRED" };

    const expected = Buffer.from(otp.codeHash, "hex");
    const actual = Buffer.from(otpHash(code), "hex");
    if (!timingSafeEqual(expected, actual)) {
      await transaction.emailOtp.update({
        where: { id: otp.id },
        data: { attempts: { increment: 1 } },
      });
      return { error: "INVALID" };
    }

    await transaction.emailOtp.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });
    return { userId: user.id };
  });
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_request, response) => {
    response.status(429).json({
      error: { code: "RATE_LIMITED", message: "Bạn thử quá nhiều lần. Vui lòng chờ ít phút." },
    });
  },
});

router.get("/csrf", (_request, response) => {
  response.json({ csrfToken: setCsrfCookie(response) });
});

router.post(
  "/register",
  loginLimiter,
  asyncHandler(async (request, response) => {
    const input = registerSchema.parse(request.body);
    const phone = normalizeVietnamesePhone(input.phone);
    const passwordHash = await bcrypt.hash(input.password, 12);
    const code = makeOtp();

    const user = await prisma.user.create({
      data: {
        fullName: input.fullName,
        email: input.email,
        phone,
        passwordHash,
        termsAcceptedAt: new Date(),
        otpCodes: {
          create: {
            purpose: OtpPurpose.EMAIL_VERIFY,
            codeHash: otpHash(code),
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
          },
        },
      },
    });
    await sendOtpEmail(user.email, code, "EMAIL_VERIFY");
    response.status(201).json({
      message: "Đăng ký thành công. Vui lòng kiểm tra email để xác minh tài khoản.",
      user: toPublicUser(user),
    });
  }),
);

router.post(
  "/verify-email",
  loginLimiter,
  asyncHandler(async (request, response) => {
    const input = z
      .object({ email: z.string().email().transform((value) => value.toLowerCase()), code: otpCodeSchema })
      .parse(request.body);
    const result = await verifyOtp(input.email, OtpPurpose.EMAIL_VERIFY, input.code);
    if ("error" in result) {
      throw new AppError(400, `OTP_${result.error}`, "Mã xác minh không hợp lệ hoặc đã hết hạn.");
    }
    const user = await prisma.user.update({
      where: { id: result.userId },
      data: { emailVerifiedAt: new Date() },
    });
    response.json({ message: "Email đã được xác minh.", user: toPublicUser(user) });
  }),
);

router.post(
  "/resend-verification",
  loginLimiter,
  asyncHandler(async (request, response) => {
    const { email } = z
      .object({ email: z.string().email().transform((value) => value.toLowerCase()) })
      .parse(request.body);
    const user = await prisma.user.findUnique({ where: { email } });
    if (user && !user.emailVerifiedAt && user.isActive) {
      const code = await saveOtp(user.id, OtpPurpose.EMAIL_VERIFY);
      await sendOtpEmail(user.email, code, "EMAIL_VERIFY");
    }
    response.json({ message: "Nếu tài khoản cần xác minh, email hướng dẫn sẽ được gửi." });
  }),
);

router.post(
  "/login",
  loginLimiter,
  asyncHandler(async (request, response) => {
    const input = z
      .object({
        identifier: z.string().trim().min(1).max(254),
        password: z.string().min(1).max(128),
        rememberMe: z.boolean().default(false),
      })
      .parse(request.body);
    const identifier = input.identifier.includes("@")
      ? input.identifier.toLowerCase()
      : normalizeVietnamesePhone(input.identifier);
    const user = await prisma.user.findFirst({
      where: identifier.includes("@") ? { email: identifier } : { phone: identifier },
    });
    const validPassword = await bcrypt.compare(input.password, user?.passwordHash ?? (await dummyPasswordHash));
    if (!user || !validPassword || !user.isActive) {
      throw new AppError(401, "INVALID_CREDENTIALS", "Email/số điện thoại hoặc mật khẩu chưa đúng.");
    }

    const csrfToken = await issueSession(response, user, input.rememberMe);
    response.json({ user: toPublicUser(user), csrfToken });
  }),
);

router.post(
  "/refresh",
  loginLimiter,
  requireCsrf,
  asyncHandler(async (request, response) => {
    const refreshToken = request.cookies?.mk_refresh as string | undefined;
    if (!refreshToken) throw new AppError(401, "REFRESH_TOKEN_MISSING", "Vui lòng đăng nhập lại.");

    let payload: JwtPayload;
    try {
      const decoded = jwt.verify(refreshToken, config.JWT_REFRESH_SECRET);
      if (
        typeof decoded === "string" ||
        typeof decoded.sub !== "string" ||
        typeof decoded.jti !== "string"
      ) {
        throw new AppError(401, "INVALID_REFRESH_TOKEN", "Phiên đăng nhập không hợp lệ.");
      }
      payload = decoded;
    } catch {
      throw new AppError(401, "INVALID_REFRESH_TOKEN", "Phiên đăng nhập đã hết hạn.");
    }

    const session = await prisma.refreshSession.findUnique({
      where: { tokenHash: tokenHash(refreshToken) },
      include: { user: true },
    });
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      session.user.id !== payload.sub ||
      !session.user.isActive
    ) {
      throw new AppError(401, "INVALID_REFRESH_TOKEN", "Phiên đăng nhập đã hết hạn.");
    }

    const rememberMe = session.expiresAt.getTime() - session.createdAt.getTime() > 24 * 60 * 60 * 1000;
    await prisma.$transaction(async (transaction) => {
      const revoked = await transaction.refreshSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (revoked.count !== 1) {
        throw new AppError(401, "REFRESH_TOKEN_REUSED", "Phiên đăng nhập đã được làm mới ở nơi khác.");
      }
      const lifetimeMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 12 * 60 * 60 * 1000;
      const nextToken = jwt.sign(
        { role: session.user.role, jti: randomBytes(16).toString("hex") },
        config.JWT_REFRESH_SECRET,
        {
        subject: session.user.id,
        expiresIn: Math.floor(lifetimeMs / 1000),
        },
      );
      await transaction.refreshSession.create({
        data: {
          userId: session.user.id,
          tokenHash: tokenHash(nextToken),
          expiresAt: new Date(Date.now() + lifetimeMs),
        },
      });
      const accessToken = jwt.sign({ role: session.user.role }, config.JWT_ACCESS_SECRET, {
        subject: session.user.id,
        expiresIn: "15m",
      });
      response.cookie("mk_access", accessToken, cookieOptions(15 * 60 * 1000));
      response.cookie("mk_refresh", nextToken, cookieOptions(lifetimeMs, "/api/v1/auth"));
      setSessionMarker(response, lifetimeMs);
    });
    const csrfToken = setCsrfCookie(response);
    response.json({ user: toPublicUser(session.user), csrfToken });
  }),
);

router.post(
  "/logout",
  requireCsrf,
  asyncHandler(async (request, response) => {
    const refreshToken = request.cookies?.mk_refresh as string | undefined;
    if (refreshToken) {
      await prisma.refreshSession.updateMany({
        where: { tokenHash: tokenHash(refreshToken), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    response.clearCookie("mk_access", cookieOptions(0));
    response.clearCookie("mk_refresh", cookieOptions(0, "/api/v1/auth"));
    response.clearCookie("mk_csrf", { ...cookieBase, httpOnly: false, path: "/" });
    response.clearCookie("mk_session", { ...cookieBase, httpOnly: false, path: "/" });
    response.status(204).end();
  }),
);

router.post(
  "/forgot-password",
  loginLimiter,
  asyncHandler(async (request, response) => {
    const { email } = z
      .object({ email: z.string().email().transform((value) => value.toLowerCase()) })
      .parse(request.body);
    const user = await prisma.user.findUnique({ where: { email } });
    if (user?.isActive) {
      const code = await saveOtp(user.id, OtpPurpose.PASSWORD_RESET);
      await sendOtpEmail(user.email, code, "PASSWORD_RESET");
    }
    response.json({ message: "Nếu email có tài khoản, hướng dẫn đặt lại mật khẩu sẽ được gửi." });
  }),
);

router.post(
  "/reset-password",
  loginLimiter,
  asyncHandler(async (request, response) => {
    const input = z
      .object({
        email: z.string().email().transform((value) => value.toLowerCase()),
        code: otpCodeSchema,
        password: strongPassword,
      })
      .parse(request.body);
    const result = await verifyOtp(input.email, OtpPurpose.PASSWORD_RESET, input.code);
    if ("error" in result) {
      throw new AppError(400, `OTP_${result.error}`, "Mã xác minh không hợp lệ hoặc đã hết hạn.");
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    await prisma.$transaction([
      prisma.user.update({ where: { id: result.userId }, data: { passwordHash } }),
      prisma.refreshSession.updateMany({
        where: { userId: result.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    response.json({ message: "Mật khẩu đã được cập nhật. Vui lòng đăng nhập lại." });
  }),
);

router.post(
  "/google",
  loginLimiter,
  asyncHandler(async (request, response) => {
    if (!config.GOOGLE_CLIENT_ID) {
      throw new AppError(503, "GOOGLE_AUTH_NOT_CONFIGURED", "Đăng nhập Google chưa được cấu hình.");
    }
    const { idToken, acceptedTerms } = z
      .object({ idToken: z.string().min(1), acceptedTerms: z.literal(true) })
      .parse(request.body);
    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: config.GOOGLE_CLIENT_ID,
    });
    const googleUser = ticket.getPayload();
    if (!googleUser?.sub || !googleUser.email || googleUser.email_verified !== true) {
      throw new AppError(401, "GOOGLE_IDENTITY_UNVERIFIED", "Không thể xác minh tài khoản Google.");
    }

    const email = googleUser.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing?.googleSubject && existing.googleSubject !== googleUser.sub) {
      throw new AppError(409, "GOOGLE_ACCOUNT_CONFLICT", "Email đã liên kết với tài khoản Google khác.");
    }
    if (existing && !existing.isActive) {
      throw new AppError(401, "ACCOUNT_UNAVAILABLE", "Tài khoản không còn hoạt động.");
    }
    const user = existing
      ? await prisma.user.update({
          where: { id: existing.id },
          data: { googleSubject: googleUser.sub, emailVerifiedAt: existing.emailVerifiedAt ?? new Date() },
        })
      : await prisma.user.create({
          data: {
            fullName: googleUser.name?.trim() || email.split("@")[0],
            email,
            googleSubject: googleUser.sub,
            termsAcceptedAt: new Date(),
            emailVerifiedAt: new Date(),
          },
        });

    const csrfToken = await issueSession(response, user, false);
    response.json({ user: toPublicUser(user), csrfToken });
  }),
);

export default router;
