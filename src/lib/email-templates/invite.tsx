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

interface InviteEmailProps {
  siteName: string
  siteUrl: string
  confirmationUrl: string
}

export const InviteEmail = ({
  siteName,
  siteUrl,
  confirmationUrl,
}: InviteEmailProps) => (
  <AuthEmailLayout preview={`You've been invited to join ${siteName}`}>
    <Heading style={authHeadingStyle}>You've been invited</Heading>
    <Text style={authTextStyle}>
      You've been invited to join{' '}
      <Link href={siteUrl} style={authLinkStyle}>
        <strong>{siteName}</strong>
      </Link>
      . Click the button below to accept the invitation and create your account.
    </Text>
    <Button className="dm-btn" style={authButtonStyle} href={confirmationUrl}>
      Accept Invitation
    </Button>
    <Text style={authFooterStyle}>
      If you weren't expecting this invitation, you can safely ignore this email.
    </Text>
  </AuthEmailLayout>
)

export default InviteEmail
