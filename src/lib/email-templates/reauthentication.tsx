import * as React from "react";
import { Heading, Text } from "@react-email/components";

import { AuthEmailLayout, codeStyle, headingStyle, noteStyle, textStyle } from "./shared";

interface ReauthenticationEmailProps {
  token: string;
}

export const ReauthenticationEmail = ({ token }: ReauthenticationEmailProps) => (
  <AuthEmailLayout preview="Kode verifikasi akun">
    <Heading style={headingStyle}>Kode verifikasi akun</Heading>
    <Text style={textStyle}>Gunakan kode berikut untuk mengonfirmasi identitas Anda:</Text>
    <Text style={codeStyle}>{token}</Text>
    <Text style={noteStyle}>
      Kode ini akan segera kedaluwarsa. Jika Anda tidak memintanya, abaikan email ini.
    </Text>
  </AuthEmailLayout>
);

export default ReauthenticationEmail;
