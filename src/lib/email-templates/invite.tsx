import * as React from "react";
import { Button, Heading, Text } from "@react-email/components";

import { AuthEmailLayout, buttonStyle, headingStyle, noteStyle, textStyle } from "./shared";

interface InviteEmailProps {
  siteName: string;
  siteUrl: string;
  confirmationUrl: string;
}

export const InviteEmail = ({ siteName, confirmationUrl }: InviteEmailProps) => (
  <AuthEmailLayout preview={`Undangan bergabung dengan ${siteName}`}>
    <Heading style={headingStyle}>Undangan bergabung</Heading>
    <Text style={textStyle}>
      Anda diundang untuk bergabung dengan <strong>{siteName}</strong>. Tekan tombol berikut untuk
      menerima undangan dan menyiapkan akun. Hak akses operasional mengikuti persetujuan manajemen.
    </Text>
    <Button className="dm-btn" style={buttonStyle} href={confirmationUrl}>
      Terima Undangan
    </Button>
    <Text style={noteStyle}>Jika Anda tidak mengharapkan undangan ini, abaikan email ini.</Text>
  </AuthEmailLayout>
);

export default InviteEmail;
