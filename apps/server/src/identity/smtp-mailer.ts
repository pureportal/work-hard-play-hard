import type { Mailer } from "@pureportal/auth";
import { createTransport } from "nodemailer";

const DEFAULT_SMTP_PORT = 587;

interface EmailTransport {
  sendMail(message: { from: string; to: string; subject: string; text: string; html: string }): Promise<unknown>;
}

interface SmtpTransportOptions {
  host: string;
  port: number;
  secure: boolean;
  requireTLS: boolean;
  connectionTimeout: number;
  greetingTimeout: number;
  socketTimeout: number;
  auth?: { user: string; pass: string };
}

type SmtpTransportFactory = (options: SmtpTransportOptions) => EmailTransport;

const defaultTransportFactory: SmtpTransportFactory = (options) => {
  const transport = createTransport(options);
  return { sendMail: (message) => transport.sendMail(message) };
};

export function createSmtpMailer(
  environment: NodeJS.ProcessEnv = process.env,
  transportFactory: SmtpTransportFactory = defaultTransportFactory,
): Mailer | null {
  const host = environment.SMTP_HOST?.trim();
  const from = environment.SMTP_FROM?.trim();
  const username = environment.SMTP_USERNAME?.trim();
  const password = environment.SMTP_PASSWORD;
  if (!host && !from && !username && !password) return null;
  if (!host || !from) throw new Error("SMTP_HOST and SMTP_FROM are required when email delivery is configured.");
  if (Boolean(username) !== Boolean(password)) throw new Error("SMTP_USERNAME and SMTP_PASSWORD must be configured together.");
  const secure = parseSmtpSecure(environment.SMTP_SECURE);
  const transport = transportFactory({
    host,
    port: parseSmtpPort(environment.SMTP_PORT, secure),
    secure,
    requireTLS: !secure,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    ...(username && password ? { auth: { user: username, pass: password } } : {}),
  });
  return {
    async send(message) {
      await transport.sendMail({ from, ...message });
    },
  };
}

function parseSmtpSecure(value: string | undefined): boolean {
  const normalized = value?.trim().toLowerCase();
  if (!normalized || normalized === "false") return false;
  if (normalized === "true") return true;
  throw new Error("SMTP_SECURE must be true or false.");
}

function parseSmtpPort(value: string | undefined, secure: boolean): number {
  const normalized = value?.trim();
  if (!normalized) return secure ? 465 : DEFAULT_SMTP_PORT;
  const port = /^\d+$/.test(normalized) ? Number(normalized) : 0;
  if (port < 1 || port > 65_535) throw new Error("SMTP_PORT must be an integer between 1 and 65535.");
  return port;
}
