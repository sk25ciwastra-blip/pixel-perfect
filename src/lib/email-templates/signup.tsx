import * as React from "react";
import { Button, Heading, Link, Text } from "@react-email/components";

import {
  AuthEmailLayout,
  buttonStyle,
  headingStyle,
  linkStyle,
  noteStyle,
  textStyle,
} from "./shared";

interface SignupEmailProps {
  siteName: string;
  siteUrl: string;
  recipient: string;
  confirmationUrl: string;
}

export const SignupEmail = ({ siteName, recipient, confirmationUrl }: SignupEmailProps) => (
  <AuthEmailLayout preview={`Verifikasi alamat email untuk ${siteName}`}>
    <Heading style={headingStyle}>Verifikasi alamat email</Heading>
    <Text style={textStyle}>
      Terima kasih telah mendaftar untuk <strong>{siteName}</strong>. Hak akses karyawan tetap memerlukan persetujuan manajemen.
    </Text>
    <Text style={textStyle}>
      Konfirmasikan alamat email (
      <Link href={`mailto:${recipient}`} style={linkStyle}>
        {recipient}
      </Link>
      ) dengan menekan tombol berikut:
    </Text>
    <Button className="dm-btn" style={buttonStyle} href={confirmationUrl}>
      Verifikasi Email
    </Button>
    <Text style={noteStyle}>Jika Anda tidak membuat akun, abaikan email ini.</Text>
  </AuthEmailLayout>
);

export default SignupEmail;
