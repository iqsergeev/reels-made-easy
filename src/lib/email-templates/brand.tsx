/** Общая оболочка писем авторизации: стиль xReels, внешний фон белый. */
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import type { ReactNode } from "react";
import { SITE_ORIGIN } from "../site-origin";
import { SUPPORT_TELEGRAM_HANDLE, SUPPORT_TELEGRAM_URL } from "../support-contact";

export const BRAND_NAME = "xReels";
export const BRAND_SITE = SITE_ORIGIN;

/** Цвета как на сайте: кнопка #d4ff3a, внешний фон письма только #ffffff. */
export const emailColors = {
  outer: "#ffffff",
  card: "#f7f8f4",
  border: "#eceee6",
  ink: "#0e0f12",
  text: "#15171a",
  muted: "#5b5f66",
  button: "#d4ff3a",
} as const;

type BrandEmailProps = {
  preview: string;
  title: string;
  children: ReactNode;
  buttonLabel?: string;
  href?: string;
  ignore?: string;
  extra?: ReactNode;
};

export function BrandEmail({
  preview,
  title,
  children,
  buttonLabel,
  href,
  ignore,
  extra,
}: BrandEmailProps) {
  return (
    <Html lang="ru">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ margin: 0, padding: 0, backgroundColor: emailColors.outer }}>
        <Container
          style={{
            maxWidth: "480px",
            padding: "32px 16px",
            fontFamily: "Arial, Helvetica, sans-serif",
          }}
        >
          <Text
            style={{
              margin: "0 0 16px",
              color: emailColors.ink,
              fontSize: "14px",
              fontWeight: "bold",
            }}
          >
            {BRAND_NAME}
          </Text>
          <Section
            style={{
              backgroundColor: emailColors.card,
              border: `1px solid ${emailColors.border}`,
              borderRadius: "16px",
              padding: "28px",
            }}
          >
            <Heading
              as="h1"
              style={{
                margin: "0 0 12px",
                fontSize: "22px",
                lineHeight: "1.3",
                color: emailColors.ink,
                fontWeight: "bold",
              }}
            >
              {title}
            </Heading>
            <Section
              style={{
                margin: "0 0 20px",
                fontSize: "16px",
                lineHeight: "1.5",
                color: emailColors.text,
              }}
            >
              {children}
            </Section>
            {buttonLabel && href ? (
              <>
                <Button
                  href={href}
                  style={{
                    display: "inline-block",
                    padding: "14px 24px",
                    backgroundColor: emailColors.button,
                    color: emailColors.ink,
                    textDecoration: "none",
                    fontWeight: "bold",
                    fontSize: "16px",
                    borderRadius: "12px",
                  }}
                >
                  {buttonLabel}
                </Button>
                <Text
                  style={{
                    margin: "16px 0 0",
                    fontSize: "13px",
                    lineHeight: "1.5",
                    color: emailColors.muted,
                  }}
                >
                  Если кнопка не открывается,{" "}
                  <Link
                    href={href}
                    style={{ color: emailColors.muted, textDecoration: "underline" }}
                  >
                    открой эту ссылку
                  </Link>
                  .
                </Text>
              </>
            ) : null}
            {extra}
            {ignore ? (
              <Text
                style={{
                  margin: "16px 0 0",
                  fontSize: "13px",
                  lineHeight: "1.5",
                  color: emailColors.muted,
                }}
              >
                {ignore}
              </Text>
            ) : null}
          </Section>
          <Text
            style={{
              margin: "20px 0 0",
              fontSize: "12px",
              lineHeight: "1.5",
              color: emailColors.muted,
            }}
          >
            Письмо от{" "}
            <Link href={BRAND_SITE} style={{ color: emailColors.muted }}>
              xReels
            </Link>
            .
            <br />
            Помощь: Telegram{" "}
            <Link href={SUPPORT_TELEGRAM_URL} style={{ color: emailColors.muted }}>
              {SUPPORT_TELEGRAM_HANDLE}
            </Link>
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

export function EmailBody({ children }: { children: ReactNode }) {
  return (
    <Text style={{ margin: 0, fontSize: "16px", lineHeight: "1.5", color: emailColors.text }}>
      {children}
    </Text>
  );
}

/** Крупный код из письма (вход по коду). Пусто, если кода нет: тогда остаётся только ссылка. */
export function EmailCode({ code }: { code?: string | null | undefined }) {
  if (!code) return null;
  return (
    <Text
      style={{
        margin: "20px 0 4px",
        fontSize: "32px",
        lineHeight: "1.2",
        letterSpacing: "0.12em",
        fontWeight: "bold",
        color: emailColors.ink,
        textAlign: "center",
      }}
    >
      {code}
    </Text>
  );
}
