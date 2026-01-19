// src/logging/config/redaction.ts

export function getDefaultRedactKeys(): string[] {
  return [
    "authorization",
    "cookie",
    "set-cookie",
    "password",
    "token",
    "secret",
    "api_key",
    "client_secret",
  ];
}
