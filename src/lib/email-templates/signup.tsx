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

interface SignupEmailProps {
  siteName: string
  siteUrl: string
  recipient: string
  confirmationUrl: string
}

export const SignupEmail = ({
  siteName,
  siteUrl,
  recipient,
  confirmationUrl,
}: SignupEmailProps) => (
  <AuthEmailLayout preview={`Confirm your email for ${siteName}`}>
    <Heading style={authHeadingStyle}>Confirm your email</Heading>
    <Text style={authTextStyle}>
      Thanks for signing up for{' '}
      <Link href={siteUrl} style={authLinkStyle}>
        <strong>{siteName}</strong>
      </Link>
      !
    </Text>
    <Text style={authTextStyle}>
      Please confirm your email address (
      <Link href={`mailto:${recipient}`} style={authLinkStyle}>
        {recipient}
      </Link>
      ) by clicking the button below:
    </Text>
    <Button className="dm-btn" style={authButtonStyle} href={confirmationUrl}>
      Verify Email
    </Button>
    <Text style={authFooterStyle}>
      If you didn't create an account, you can safely ignore this email.
    </Text>
  </AuthEmailLayout>
)

export default SignupEmail
