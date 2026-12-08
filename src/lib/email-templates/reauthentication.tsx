import * as React from 'react'
import { Heading, Text } from '@react-email/components'
import {
  AuthEmailLayout,
  authCodeStyle,
  authFooterStyle,
  authHeadingStyle,
  authTextStyle,
} from './auth-email-layout'

interface ReauthenticationEmailProps {
  token: string
}

export const ReauthenticationEmail = ({ token }: ReauthenticationEmailProps) => (
  <AuthEmailLayout preview="Your verification code">
    <Heading style={authHeadingStyle}>Confirm reauthentication</Heading>
    <Text style={authTextStyle}>Use the code below to confirm your identity:</Text>
    <Text style={authCodeStyle}>{token}</Text>
    <Text style={authFooterStyle}>
      This code will expire shortly. If you didn't request this, you can safely ignore this email.
    </Text>
  </AuthEmailLayout>
)

export default ReauthenticationEmail
