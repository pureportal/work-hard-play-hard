import { describe, expect, it, vi } from "vitest";
import { createSmtpMailer } from "./smtp-mailer.js";

describe("SMTP mailer", () => {
  it("requires STARTTLS by default and sends from the configured sender", async () => {
    const sendMail = vi.fn(async () => undefined);
    const transportFactory = vi.fn(() => ({ sendMail }));
    const mailer = createSmtpMailer({ SMTP_HOST: "smtp.example.com", SMTP_FROM: "office@example.com" }, transportFactory)!;
    expect(transportFactory).toHaveBeenCalledWith(expect.objectContaining({ secure: false, requireTLS: true, port: 587 }));
    await mailer.send({ to: "person@example.com", subject: "Code", text: "123456", html: "<p>123456</p>" });
    expect(sendMail).toHaveBeenCalledWith({ from: "office@example.com", to: "person@example.com", subject: "Code", text: "123456", html: "<p>123456</p>" });
  });

  it("stays disabled when SMTP is not configured", () => {
    const transportFactory = vi.fn();
    expect(createSmtpMailer({ SMTP_PORT: "587", SMTP_SECURE: "false" }, transportFactory)).toBeNull();
    expect(transportFactory).not.toHaveBeenCalled();
  });

  it("configures authenticated implicit TLS delivery", () => {
    const transportFactory = vi.fn(() => ({ sendMail: vi.fn() }));
    createSmtpMailer({
      SMTP_HOST: "smtp.example.com",
      SMTP_SECURE: "true",
      SMTP_USERNAME: "northstar",
      SMTP_PASSWORD: "secret value",
      SMTP_FROM: "Northstar <office@example.com>",
    }, transportFactory);
    expect(transportFactory).toHaveBeenCalledWith({
      host: "smtp.example.com",
      port: 465,
      secure: true,
      requireTLS: false,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
      auth: { user: "northstar", pass: "secret value" },
    });
  });

  it.each([
    [{ SMTP_HOST: "smtp.example.com" }, "SMTP_HOST and SMTP_FROM"],
    [{ SMTP_FROM: "office@example.com" }, "SMTP_HOST and SMTP_FROM"],
    [{ SMTP_HOST: "smtp.example.com", SMTP_FROM: "office@example.com", SMTP_USERNAME: "user" }, "SMTP_USERNAME and SMTP_PASSWORD"],
    [{ SMTP_HOST: "smtp.example.com", SMTP_FROM: "office@example.com", SMTP_PORT: "zero" }, "SMTP_PORT"],
    [{ SMTP_HOST: "smtp.example.com", SMTP_FROM: "office@example.com", SMTP_SECURE: "sometimes" }, "SMTP_SECURE"],
  ])("rejects invalid SMTP configuration", (environment, message) => {
    expect(() => createSmtpMailer(environment, vi.fn())).toThrow(message);
  });
});
