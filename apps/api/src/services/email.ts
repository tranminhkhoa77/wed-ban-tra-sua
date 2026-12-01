import nodemailer, { type Transporter } from "nodemailer";
import { config } from "../config";
import { AppError } from "../errors";

let transporter: Transporter | undefined;

function getTransporter(): Transporter {
  if (!config.SMTP_HOST) {
    throw new AppError(503, "EMAIL_NOT_CONFIGURED", "Dịch vụ email chưa được cấu hình.");
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      secure: config.SMTP_SECURE,
      ...(config.SMTP_USER
        ? { auth: { user: config.SMTP_USER, pass: config.SMTP_PASSWORD ?? "" } }
        : {}),
    });
  }
  return transporter;
}

export async function sendOtpEmail(
  email: string,
  code: string,
  purpose: "EMAIL_VERIFY" | "PASSWORD_RESET",
): Promise<void> {
  const subject = purpose === "EMAIL_VERIFY" ? "Xác minh tài khoản Minh Khoa" : "Đặt lại mật khẩu";
  const instruction =
    purpose === "EMAIL_VERIFY"
      ? "Dùng mã này để xác minh địa chỉ email của bạn."
      : "Dùng mã này để đặt lại mật khẩu tài khoản.";

  await getTransporter().sendMail({
    from: config.MAIL_FROM,
    to: email,
    subject,
    text: `${instruction}\nMã xác minh: ${code}\nMã có hiệu lực trong 10 phút. Nếu bạn không yêu cầu, hãy bỏ qua email này.`,
  });
}
