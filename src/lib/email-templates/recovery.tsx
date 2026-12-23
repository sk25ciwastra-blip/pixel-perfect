import * as React from "react";
import { Button, Heading, Text } from "@react-email/components";

import { AuthEmailLayout, buttonStyle, headingStyle, noteStyle, textStyle } from "./shared";

interface RecoveryEmailProps {
  siteName: string;
  confirmationUrl: string;
}

export const RecoveryEmail = ({ siteName, confirmationUrl }: RecoveryEmailProps) => (
  <AuthEmailLayout preview={`Atur ulang password untuk ${siteName}`}>
    <Heading style={headingStyle}>Atur ulang password</Heading>
    <Text style={textStyle}>
      Kami menerima permintaan untuk mengatur ulang password akun <strong>{siteName}</strong>. Tekan
      tombol berikut untuk memilih password baru.
    </Text>
    <Button className="dm-btn" style={buttonStyle} href={confirmationUrl}>
      Atur Ulang Password
    </Button>
    <Text style={noteStyle}>
      Jika Anda tidak meminta pengaturan ulang, abaikan email ini. Password Anda tidak akan berubah.
    </Text>
  </AuthEmailLayout>
);

export default RecoveryEmail;
