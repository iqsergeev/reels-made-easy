import * as React from 'react'
import { Button, Heading, Text } from '@react-email/components'
import {
  AuthEmailLayout,
  authButtonStyle,
  authFooterStyle,
  authHeadingStyle,
  authTextStyle,
} from './auth-email-layout'

interface RecoveryEmailProps {
  siteName: string
  confirmationUrl: string
}

export const RecoveryEmail = ({
  siteName,
  confirmationUrl,
}: RecoveryEmailProps) => (
  <AuthEmailLayout preview={`Reset your password for ${siteName}`}>
    <Heading style={authHeadingStyle}>Reset your password</Heading>
    <Text style={authTextStyle}>
      We received a request to reset your password for {siteName}. Click the button below to
      choose a new password.
    </Text>
    <Button className="dm-btn" style={authButtonStyle} href={confirmationUrl}>
      Reset Password
    </Button>
    <Text style={authFooterStyle}>
      If you didn't request a password reset, you can safely ignore this email. Your password will
      not be changed.
    </Text>
  </AuthEmailLayout>
)

export default RecoveryEmail
