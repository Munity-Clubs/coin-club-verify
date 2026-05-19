import crypto from "crypto";
import { PublicKey } from "@solana/web3.js";
import nacl from "tweetnacl";

import { DEFAULT_CHALLENGE_TTL_MS } from "./constants.js";
import { ChallengeError } from "./errors.js";

export function createChallengeNonce(byteLength = 16) {
  return crypto.randomBytes(byteLength).toString("hex");
}

function toTimeMs(value, fieldName) {
  const ms =
    value instanceof Date ? value.getTime() : new Date(value).getTime();
  if (!Number.isFinite(ms)) {
    throw new ChallengeError(
      "invalid_challenge",
      `${fieldName} must be a valid date`,
    );
  }
  return ms;
}

export function buildChallengeMessage({ origin, coinMint, nonce, issuedAt }) {
  return [
    `${origin} wants you to prove deployer authority for a Solana coin.`,
    "",
    `Coin: ${coinMint}`,
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt}`,
  ].join("\n");
}

export function createDeployerChallenge({
  origin,
  coinMint,
  subject,
  nonce = createChallengeNonce(),
  now = new Date(),
  ttlMs = DEFAULT_CHALLENGE_TTL_MS,
} = {}) {
  if (!origin || typeof origin !== "string") {
    throw new ChallengeError("invalid_challenge", "origin is required");
  }
  if (!coinMint || typeof coinMint !== "string") {
    throw new ChallengeError("invalid_challenge", "coinMint is required");
  }
  if (!nonce || typeof nonce !== "string") {
    throw new ChallengeError("invalid_challenge", "nonce is required");
  }
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
    throw new ChallengeError("invalid_challenge", "ttlMs must be positive");
  }

  const issuedAtMs = toTimeMs(now, "now");
  const issuedAt = new Date(issuedAtMs).toISOString();
  const exp = issuedAtMs + ttlMs;
  const payload = {
    nonce,
    coinMint: coinMint.trim(),
    issuedAt,
    exp,
  };
  if (subject !== undefined && subject !== null) {
    payload.subject = String(subject);
  }

  return {
    payload,
    message: buildChallengeMessage({
      origin,
      coinMint: payload.coinMint,
      nonce,
      issuedAt,
    }),
    issuedAt,
    expiresAt: new Date(exp).toISOString(),
  };
}

export function encodeChallengePayload(payload) {
  if (!payload || typeof payload !== "object") {
    throw new ChallengeError("invalid_challenge", "payload is required");
  }
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64");
}

export function decodeChallengePayload(encoded) {
  try {
    const json = Buffer.from(String(encoded || ""), "base64").toString("utf8");
    const payload = JSON.parse(json);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new Error("not an object");
    }
    return payload;
  } catch {
    throw new ChallengeError(
      "invalid_challenge",
      "Challenge payload is not valid base64 JSON",
    );
  }
}

export function validateDeployerChallenge({
  payload,
  coinMint,
  subject,
  now = new Date(),
} = {}) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new ChallengeError("invalid_challenge", "Challenge payload missing");
  }
  if (!payload.nonce || typeof payload.nonce !== "string") {
    throw new ChallengeError("invalid_challenge", "Challenge nonce missing");
  }
  if (!payload.issuedAt || typeof payload.issuedAt !== "string") {
    throw new ChallengeError("invalid_challenge", "Challenge issuedAt missing");
  }
  toTimeMs(payload.issuedAt, "issuedAt");

  if (!Number.isFinite(payload.exp)) {
    throw new ChallengeError("invalid_challenge", "Challenge expiry missing");
  }
  if (toTimeMs(now, "now") >= payload.exp) {
    throw new ChallengeError("expired_challenge", "Challenge expired");
  }

  const expectedCoinMint = String(coinMint || "").trim();
  if (!expectedCoinMint || payload.coinMint !== expectedCoinMint) {
    throw new ChallengeError(
      "challenge_mismatch",
      "Challenge coinMint mismatch",
    );
  }

  if (
    subject !== undefined &&
    subject !== null &&
    String(payload.subject || "") !== String(subject)
  ) {
    throw new ChallengeError(
      "challenge_mismatch",
      "Challenge subject mismatch",
    );
  }

  return payload;
}

export function verifyChallengeSignature({
  message,
  signatureBase64,
  deployerWallet,
}) {
  try {
    const sigBytes = Buffer.from(String(signatureBase64 || ""), "base64");
    const msgBytes = Buffer.from(String(message || ""), "utf8");
    const pk = new PublicKey(deployerWallet);
    return nacl.sign.detached.verify(
      new Uint8Array(msgBytes),
      new Uint8Array(sigBytes),
      pk.toBytes(),
    );
  } catch {
    return false;
  }
}
