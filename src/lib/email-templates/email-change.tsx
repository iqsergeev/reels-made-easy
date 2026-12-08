import * as React from 'react'
import { Button, Heading, Link, Text } from '@react-email/components'
import {
  AuthEmailLayout,
  authButtonStyle,
  authFooterStyle,
  authHeadingStyle,
  authLinkStyle,
  authTextStyle,
} from './auth-email-layout'

interface EmailChangeEmailProps {
  siteName: string
  // oldEmail is the user's current address (HookData.OldEmail). For the
  // NEW-recipient half of a secure email_change fanout, `email` equals the
  // recipient (NEW), so the "from" line must render oldEmail to read
  // "from OLD to NEW" instead of "from NEW to NEW".
  oldEmail: string
  email: string
  newEmail: string
  confirmationUrl: string
}

export const EmailChangeEmail = ({
  siteName,
  oldEmail,
  newEmail,
  confirmationUrl,
}: EmailChangeEmailProps) => (
  <AuthEmailLayout preview={`Confirm your email change for ${siteName}`}>
    <Heading style={authHeadingStyle}>Confirm your email change</Heading>
    <Text style={authTextStyle}>
      You requested to change your email address for {siteName} from{' '}
      <Link href={`mailto:${oldEmail}`} style={authLinkStyle}>
        {oldEmail}
      </Link>{' '}
      to{' '}
      <Link href={`mailto:${newEmail}`} style={authLinkStyle}>
        {newEmail}
      </Link>
      .
    </Text>
    <Text style={authTextStyle}>Click the button below to confirm this change:</Text>
    <Button className="dm-btn" style={authButtonStyle} href={confirmationUrl}>
      Confirm Email Change
    </Button>
    <Text style={authFooterStyle}>
      If you didn't request this change, please secure your account immediately.
    </Text>
  </AuthEmailLayout>
)

export default EmailChangeEmail
