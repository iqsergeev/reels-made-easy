import * as React from 'react'
import {
  Body,
  Container,
  Head,
  Html,
  Preview,
  Text,
} from '@react-email/components'

interface AuthEmailLayoutProps {
  preview: string
  children: React.ReactNode
}

export const AuthEmailLayout = ({ preview, children }: AuthEmailLayoutProps) => (
  <Html lang="en" dir="ltr">
    <Head>
      <style>{darkModeCss}</style>
    </Head>
    <Preview>{preview}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={wordmark}>xReels</Text>
        {children}
      </Container>
    </Body>
  </Html>
)

export const authHeadingStyle = {
  color: '#111111',
  fontSize: '26px',
  fontWeight: 700,
  letterSpacing: '-0.02em',
  lineHeight: '1.25',
  margin: '0 0 20px',
}

export const authTextStyle = {
  color: '#5f5f5f',
  fontSize: '15px',
  lineHeight: '1.6',
  margin: '0 0 24px',
}

export const authLinkStyle = { color: '#111111', textDecoration: 'underline' }

export const authButtonStyle = {
  backgroundColor: '#111111',
  border: '1px solid #111111',
  borderRadius: '12px',
  color: '#ffffff',
  fontSize: '15px',
  fontWeight: 600,
  padding: '13px 22px',
  textDecoration: 'none',
}

export const authCodeStyle = {
  backgroundColor: '#f7f7f7',
  border: '1px solid #e4e4e4',
  borderRadius: '12px',
  color: '#111111',
  fontFamily: 'Courier, monospace',
  fontSize: '28px',
  fontWeight: 700,
  letterSpacing: '6px',
  margin: '0 0 28px',
  padding: '18px 12px',
  textAlign: 'center' as const,
}

export const authFooterStyle = {
  color: '#5f5f5f',
  fontSize: '12px',
  lineHeight: '1.5',
  margin: '30px 0 0',
}

const main = {
  backgroundColor: '#ffffff',
  fontFamily: 'Inter, Arial, sans-serif',
  margin: '0',
}

const container = { margin: '0 auto', maxWidth: '520px', padding: '32px 24px' }

const wordmark = {
  color: '#111111',
  fontSize: '24px',
  fontWeight: 700,
  letterSpacing: '-0.04em',
  margin: '0 0 36px',
}

// Rendered as a text child, which React may HTML-escape: keep this CSS free of >, &, and quotes.
const darkModeCss = `
  @media (prefers-color-scheme: dark) {
    .dm-btn { background-color: #ffffff !important; color: #111111 !important; }
  }
  [data-ogsc] .dm-btn { background-color: #ffffff !important; color: #111111 !important; }
  [data-ogsb] .dm-btn { background-color: #ffffff !important; color: #111111 !important; }
`
