import * as React from "react";
import { Button, Heading, Text } from "@react-email/components";

import { AuthEmailLayout, buttonStyle, headingStyle, noteStyle, textStyle } from "./shared";

interface MagicLinkEmailProps {
  siteName: string;
  confirmationUrl: string;
}

export const MagicLinkEmail = ({ siteName, confirmationUrl }: MagicLinkEmailProps) => (
  <AuthEmailLayout preview={`Tautan masuk akun ${siteName}`}>
    <Heading style={headingStyle}>Tautan masuk akun</Heading>
    <Text style={textStyle}>
      Tekan tombol berikut untuk masuk ke <strong>{siteName}</strong>. Tautan ini akan segera
      kedaluwarsa.
    </Text>
    <Button className="dm-btn" style={buttonStyle} href={confirmationUrl}>
      Masuk ke Akun
    </Button>
    <Text style={noteStyle}>Jika Anda tidak meminta tautan ini, abaikan email ini.</Text>
  </AuthEmailLayout>
);

export default MagicLinkEmail;
