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

interface EmailChangeEmailProps {
  siteName: string;
  // Keep both native fields: the new-recipient fanout needs oldEmail for an accurate message.
  oldEmail: string;
  email: string;
  newEmail: string;
  confirmationUrl: string;
}

export const EmailChangeEmail = ({
  siteName,
  oldEmail,
  newEmail,
  confirmationUrl,
}: EmailChangeEmailProps) => (
  <AuthEmailLayout preview={`Konfirmasi perubahan email untuk ${siteName}`}>
    <Heading style={headingStyle}>Konfirmasi perubahan email</Heading>
    <Text style={textStyle}>
      Anda meminta perubahan alamat email untuk <strong>{siteName}</strong> dari{" "}
      <Link href={`mailto:${oldEmail}`} style={linkStyle}>
        {oldEmail}
      </Link>{" "}
      ke{" "}
      <Link href={`mailto:${newEmail}`} style={linkStyle}>
        {newEmail}
      </Link>
      .
    </Text>
    <Text style={textStyle}>Tekan tombol berikut untuk mengonfirmasi perubahan ini:</Text>
    <Button className="dm-btn" style={buttonStyle} href={confirmationUrl}>
      Konfirmasi Perubahan Email
    </Button>
    <Text style={noteStyle}>Jika Anda tidak meminta perubahan ini, segera amankan akun Anda.</Text>
  </AuthEmailLayout>
);

export default EmailChangeEmail;
