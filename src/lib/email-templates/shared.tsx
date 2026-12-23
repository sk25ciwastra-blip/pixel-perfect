import * as React from "react";
import {
  Body,
  Container,
  Head,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";

const LOGO_URL =
  "https://raw.githubusercontent.com/sk25ciwastra-blip/baturaden25-public-assets/47305d91e3b42e25997fd9d7ed790798037f9144/email/b25-management-sticker-170.png";

interface AuthEmailLayoutProps {
  preview: string;
  children: React.ReactNode;
}

export function AuthEmailLayout({ preview, children }: AuthEmailLayoutProps) {
  return (
    <Html lang="id" dir="ltr">
      <Head>
        <style>{darkModeCss}</style>
      </Head>
      <Preview>{preview}</Preview>
      <Body style={main}>
        <Section style={outer}>
          <Container style={card}>
            <Img src={LOGO_URL} width="170" height="70" alt="Baturaden 25 Homestay" style={logo} />
            {children}
            <Hr style={footerRule} />
            <Text style={warning}>
              Jangan pernah membagikan kode, tautan, atau password kepada siapa pun.
            </Text>
            <Text style={footer}>
              Manajemen Baturaden 25 Homestay
              <br />
              <Link href="mailto:hello@baturaden25.com" style={footerLink}>
                hello@baturaden25.com
              </Link>
            </Text>
          </Container>
        </Section>
      </Body>
    </Html>
  );
}

const main = {
  backgroundColor: "#ffffff",
  fontFamily: "Arial, Helvetica, sans-serif",
  margin: "0",
};

const outer = {
  backgroundColor: "#F2F5F8",
  padding: "24px 12px",
  width: "100%",
};

const card = {
  backgroundColor: "#ffffff",
  borderTop: "3px solid #018EFD",
  borderRadius: "8px",
  maxWidth: "560px",
  padding: "20px 28px 24px",
  width: "100%",
};

const logo = {
  display: "block",
  height: "70px",
  margin: "0 0 18px",
  objectFit: "contain" as const,
  width: "170px",
};

export const headingStyle = {
  color: "#172B3A",
  fontSize: "22px",
  fontWeight: "bold" as const,
  lineHeight: "1.3",
  margin: "0 0 18px",
};

export const textStyle = {
  color: "#45525D",
  fontSize: "14px",
  lineHeight: "1.6",
  margin: "0 0 20px",
};

export const linkStyle = {
  color: "#0066B8",
  textDecoration: "underline",
};

export const buttonStyle = {
  backgroundColor: "#0066B8",
  border: "1px solid #0066B8",
  borderRadius: "6px",
  color: "#ffffff",
  display: "inline-block",
  fontSize: "14px",
  fontWeight: "bold" as const,
  padding: "12px 20px",
  textDecoration: "none",
};

export const noteStyle = {
  color: "#65737F",
  fontSize: "12px",
  lineHeight: "1.5",
  margin: "22px 0 0",
};

export const codeStyle = {
  color: "#0066B8",
  fontFamily: "Courier, monospace",
  fontSize: "26px",
  fontWeight: "bold" as const,
  letterSpacing: "4px",
  margin: "0 0 24px",
};

const footerRule = {
  borderColor: "#DCE4EA",
  margin: "26px 0 18px",
};

const warning = {
  color: "#45525D",
  fontSize: "12px",
  fontWeight: "bold" as const,
  lineHeight: "1.5",
  margin: "0 0 14px",
};

const footer = {
  color: "#65737F",
  fontSize: "12px",
  lineHeight: "1.6",
  margin: "0",
};

const footerLink = {
  color: "#0066B8",
  textDecoration: "underline",
};

// Rendered as a text child, which React may HTML-escape: keep this CSS free of >, &, and quotes.
const darkModeCss = `
  @media (prefers-color-scheme: dark) {
    .dm-btn { background-color: #0066B8 !important; color: #ffffff !important; }
  }
  [data-ogsc] .dm-btn { background-color: #0066B8 !important; color: #ffffff !important; }
  [data-ogsb] .dm-btn { background-color: #0066B8 !important; color: #ffffff !important; }
`;
