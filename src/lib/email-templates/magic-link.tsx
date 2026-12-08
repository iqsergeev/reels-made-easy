import * as React from 'react'
import { Button, Heading, Text } from '@react-email/components'
import {
  AuthEmailLayout,
  authButtonStyle,
  authFooterStyle,
  authHeadingStyle,
  authTextStyle,
} from './auth-email-layout'

interface MagicLinkEmailProps {
  siteName: string
  confirmationUrl: string
}

export const MagicLinkEmail = ({
  siteName,
  confirmationUrl,
}: MagicLinkEmailProps) => (
  <AuthEmailLayout preview={`Your login link for ${siteName}`}>
    <Heading style={authHeadingStyle}>Your login link</Heading>
    <Text style={authTextStyle}>
      Click the button below to log in to {siteName}. This link will expire shortly.
    </Text>
    <Button className="dm-btn" style={authButtonStyle} href={confirmationUrl}>
      Log In
    </Button>
    <Text style={authFooterStyle}>
      If you didn't request this link, you can safely ignore this email.
    </Text>
  </AuthEmailLayout>
)

export default MagicLinkEmail
