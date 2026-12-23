import * as React from "react";
import { createAuthEmailHandler } from "@lovable.dev/email-js";
import { SignupEmail } from "./signup";
import { InviteEmail } from "./invite";
import { MagicLinkEmail } from "./magic-link";
import { RecoveryEmail } from "./recovery";
import { EmailChangeEmail } from "./email-change";
import { ReauthenticationEmail } from "./reauthentication";

import { checkedAuthUrl, checkedAuthCode } from "./native-auth-validation";

// Configuration
const SITE_NAME = "Baturaden 25 Management";
const SENDER_DOMAIN = "notify.baturaden25.com";
const ROOT_DOMAIN = "app.baturaden25.com";
const FROM_DOMAIN = "notify.baturaden25.com";
const SITE_URL = `https://${ROOT_DOMAIN}`;

// The SDK handler owns verification, dispatch, and retry semantics; this file
// owns only the email decisions: subjects, templates, and per-type props.
export function createB25AuthEmailHandler() {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey || process.env["B25_AUTH_EMAIL_ENABLED"] !== "true") {
    throw new Error("Custom auth email is not enabled");
  }
  return createAuthEmailHandler({
    apiKey,
    from: { name: SITE_NAME, address: `noreply@${FROM_DOMAIN}` },
    senderDomain: SENDER_DOMAIN,
    replyTo: { name: "Baturaden 25 Homestay", address: "hello@baturaden25.com" },
    ...(process.env["LOVABLE_SEND_URL"] ? { sendUrl: process.env["LOVABLE_SEND_URL"] } : {}),
    emails: {
      signup: {
        subject: "Verifikasi Alamat Email",
        render: (data) =>
          React.createElement(SignupEmail, {
            siteName: SITE_NAME,
            siteUrl: SITE_URL,
            recipient: data.email,
            confirmationUrl: checkedAuthUrl(data.url),
          }),
      },
      invite: {
        subject: "Undangan Bergabung",
        render: (data) =>
          React.createElement(InviteEmail, {
            siteName: SITE_NAME,
            siteUrl: SITE_URL,
            confirmationUrl: checkedAuthUrl(data.url),
          }),
      },
      magiclink: {
        subject: "Tautan Masuk Akun",
        render: (data) =>
          React.createElement(MagicLinkEmail, {
            siteName: SITE_NAME,
            confirmationUrl: checkedAuthUrl(data.url),
          }),
      },
      recovery: {
        subject: "Atur Ulang Password",
        render: (data) =>
          React.createElement(RecoveryEmail, {
            siteName: SITE_NAME,
            confirmationUrl: checkedAuthUrl(data.url),
          }),
      },
      email_change: {
        subject: "Konfirmasi Perubahan Email",
        render: (data) =>
          React.createElement(EmailChangeEmail, {
            siteName: SITE_NAME,
            oldEmail: data.old_email ?? "",
            email: data.email,
            newEmail: data.new_email ?? "",
            confirmationUrl: checkedAuthUrl(data.url),
          }),
      },
      reauthentication: {
        subject: "Kode Verifikasi Akun",
        render: (data) =>
          React.createElement(ReauthenticationEmail, { token: checkedAuthCode(data.token ?? "") }),
      },
    },
  });
}
