/**
 * End-to-end walkthrough: Coin Club deployer verification.
 *
 * Shows how a server issues a challenge, a client wallet signs it, and the
 * server verifies deployer authority. Designed to run directly with Node ≥ 18.
 *
 * Usage:
 *   SOLANA_RPC_URL=https://api.mainnet-beta.solana.com \
 *   node examples/server-verify-flow.js
 *
 * The script simulates a real request cycle without any HTTP framework:
 *   GET  /challenge  – server issues a TTL-bound challenge
 *   POST /verify     – server checks the wallet's signature + on-chain authority
 *
 * PREREQUISITES
 * ─────────────
 * Install peer deps:
 *   npm install @solana/web3.js tweetnacl
 *
 * This example uses a freshly generated throwaway keypair to sign, so it
 * always runs without needing your real wallet key.  The deployer-lookup step
 * does hit RPC unless you pass a stubbed connection (see the test suite for
 * that pattern).
 */

import nacl from "tweetnacl";
import { Keypair } from "@solana/web3.js";
import {
  createDeployerChallenge,
  encodeChallengePayload,
  decodeChallengePayload,
  validateDeployerChallenge,
  buildChallengeMessage,
  verifyChallengeSignature,
} from "../src/index.js";

// ─────────────────────────────────────────────────────────────────────────────
// Step 0 – Simulation setup
// ─────────────────────────────────────────────────────────────────────────────

// In production the client is a Phantom / Backpack wallet. Here we generate a
// throwaway keypair purely for the signing step.
const signerKeypair = Keypair.generate();
const signerWallet = signerKeypair.publicKey.toBase58();

// A real mint address — replace with your token's mint when testing on-chain.
// This example only hits RPC if you call verifyCoinClubDeployer (see Step 5).
const COIN_MINT = "So11111111111111111111111111111111111111112"; // wSOL placeholder

const APP_ORIGIN = "https://app.munity.club";
const APP_USER_ID = "user_abc123";

console.log("──────────────────────────────────────");
console.log(" @munityclubs/coin-club-verify tutorial run");
console.log("──────────────────────────────────────");
console.log(`Signer wallet: ${signerWallet}`);
console.log(`Coin mint:     ${COIN_MINT}`);
console.log();

// ─────────────────────────────────────────────────────────────────────────────
// Step 1 – Server: issue a deployer challenge
// ─────────────────────────────────────────────────────────────────────────────
// The server creates a nonce-bound, TTL-bound challenge and encodes the payload
// for storage (typically in an httpOnly cookie so the client never sees it).

const challenge = createDeployerChallenge({
  origin: APP_ORIGIN,
  coinMint: COIN_MINT,
  subject: APP_USER_ID,
  // ttlMs defaults to 10 minutes (DEFAULT_CHALLENGE_TTL_MS)
});

const encodedPayload = encodeChallengePayload(challenge.payload);

console.log("[Server] Challenge issued");
console.log("  Message the client must sign:");
console.log(challenge.message.split("\n").map((l) => `    ${l}`).join("\n"));
console.log(`  Expires: ${challenge.expiresAt}`);
console.log(`  Encoded payload (store in httpOnly cookie):`);
console.log(`    ${encodedPayload.slice(0, 60)}…`);
console.log();

// ─────────────────────────────────────────────────────────────────────────────
// Step 2 – Client: sign the challenge message
// ─────────────────────────────────────────────────────────────────────────────
// In a real app the client calls wallet.signMessage(messageBytes) via the
// Solana Wallet Standard / @solana/wallet-adapter-react.
//
//   const messageBytes = Buffer.from(challenge.message, "utf8");
//   const { signature } = await wallet.signMessage(messageBytes);
//   const signatureBase64 = Buffer.from(signature).toString("base64");
//
// Here we simulate it directly with the keypair.

const messageBytes = Buffer.from(challenge.message, "utf8");
const rawSignature = nacl.sign.detached(
  new Uint8Array(messageBytes),
  signerKeypair.secretKey,
);
const signatureBase64 = Buffer.from(rawSignature).toString("base64");

console.log("[Client] Signed the challenge message");
console.log(`  Signature (base64): ${signatureBase64.slice(0, 30)}…`);
console.log();

// ─────────────────────────────────────────────────────────────────────────────
// Step 3 – Server: decode + validate the stored challenge payload
// ─────────────────────────────────────────────────────────────────────────────
// The server reads its stored encoded payload (from the httpOnly cookie), then
// validates it before verifying the signature.  The encoded payload must be
// consumed (deleted) here to prevent replay.

const storedPayload = decodeChallengePayload(encodedPayload);
const validatedPayload = validateDeployerChallenge({
  payload: storedPayload,
  coinMint: COIN_MINT,
  subject: APP_USER_ID,
});
// DELETE the cookie / nonce here in production — single use.

console.log("[Server] Challenge payload validated");
console.log(`  Nonce:    ${validatedPayload.nonce}`);
console.log(`  IssuedAt: ${validatedPayload.issuedAt}`);
console.log();

// ─────────────────────────────────────────────────────────────────────────────
// Step 4 – Server: verify the wallet signature against the challenge message
// ─────────────────────────────────────────────────────────────────────────────
// Re-build the canonical message from the stored nonce + issuedAt fields so the
// server never trusts the client-supplied message string.

const canonicalMessage = buildChallengeMessage({
  origin: APP_ORIGIN,
  coinMint: COIN_MINT,
  nonce: validatedPayload.nonce,
  issuedAt: validatedPayload.issuedAt,
});

const signatureOk = verifyChallengeSignature({
  message: canonicalMessage,
  signatureBase64,
  deployerWallet: signerWallet,
});

if (!signatureOk) {
  throw new Error("[Server] Signature verification failed – aborting.");
}

console.log("[Server] Signature verified ✓");
console.log(`  Signing wallet: ${signerWallet}`);
console.log();

// ─────────────────────────────────────────────────────────────────────────────
// Step 5 – Server: verify on-chain deployer authority (RPC call)
// ─────────────────────────────────────────────────────────────────────────────
// verifyCoinClubDeployer checks that `signerWallet` matches the on-chain mint
// authority (or, for renounced/Pump.fun mints, the earliest transaction signer).
//
// This step requires a real RPC connection.  Uncomment it when testing against
// a real mint.  For CI / unit tests, pass a stubbed `connection` object as
// shown in src/__tests__/coin-club-verify.test.js.
//
//   import { verifyCoinClubDeployer } from "../src/index.js";
//
//   const result = await verifyCoinClubDeployer({
//     coinMint: COIN_MINT,
//     deployerWallet: signerWallet,
//     challengeMessage: canonicalMessage,
//     signatureBase64,
//     // Optional: enforce that the Club name starts with the on-chain symbol
//     expectedClubName: "$MYTOKEN Holders",
//     rpcUrl: process.env.SOLANA_RPC_URL,
//   });
//
//   console.log("[Server] On-chain deployer verified:", result.evidence);

console.log("[Server] On-chain RPC step skipped in tutorial (no real mint).");
console.log("  To run it: uncomment Step 5 and set SOLANA_RPC_URL.");
console.log();

// ─────────────────────────────────────────────────────────────────────────────
// Summary
// ─────────────────────────────────────────────────────────────────────────────

console.log("All steps passed:");
console.log("  ✓ Challenge issued with TTL and app-bound payload");
console.log("  ✓ Client signed the canonical message");
console.log("  ✓ Server decoded and validated the challenge payload");
console.log("  ✓ Server verified the ed25519 signature against the wallet");
console.log("  (Step 5 — on-chain RPC lookup — not run in this tutorial)");
console.log();
console.log("Next: use verifyCoinClubDeployer() for the full end-to-end verify.");
