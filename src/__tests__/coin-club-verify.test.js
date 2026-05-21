import { describe, expect, it, vi } from "vitest";
import { PublicKey } from "@solana/web3.js";
import nacl from "tweetnacl";

import {
  ChallengeError,
  CoinClubNameLockError,
  CoinClubVerifyError,
  TokenMetadataError,
  buildChallengeMessage,
  createDeployerChallenge,
  decodeChallengePayload,
  encodeChallengePayload,
  nameMatchesSymbol,
  normalizeSymbol,
  parseMetadataAccount,
  resolveDeployerWallet,
  validateDeployerChallenge,
  verifyChallengeSignature,
  verifyCoinClubDeployer,
} from "../index.js";

const COIN_MINT = "5nxjUeC4GA5m46KLpLThb5QV4cy3186sV2BZsJ64pump";
const SEED = new Uint8Array(32).fill(7);
const KEYPAIR = nacl.sign.keyPair.fromSeed(SEED);
const DEPLOYER = new PublicKey(KEYPAIR.publicKey).toBase58();

const META_NAME_LEN = 32;
const META_SYMBOL_LEN = 10;
const META_URI_LEN = 200;
const HEADER_LEN = 1 + 32 + 32;

function signBase64(message) {
  const sig = nacl.sign.detached(
    new Uint8Array(Buffer.from(message, "utf8")),
    KEYPAIR.secretKey,
  );
  return Buffer.from(sig).toString("base64");
}

function mintAuthorityResponse(authority) {
  return {
    value: {
      data: {
        parsed: {
          type: "mint",
          info: { mintAuthority: authority },
        },
      },
    },
  };
}

function spl2022ParsedValue({
  symbol = "MUNITY",
  name = "Munity",
  uri = "https://example.com/meta.json",
  program = "spl-token-2022",
} = {}) {
  return {
    data: {
      parsed: {
        info: {
          decimals: 6,
          extensions: [
            {
              extension: "tokenMetadata",
              state: { name, symbol, uri },
            },
          ],
        },
      },
      program,
    },
  };
}

function buildMetadataAccountFixture({
  name = "Munity",
  symbol = "MUNITY",
  uri = "https://example.com/meta.json",
  key = 4,
} = {}) {
  const total =
    HEADER_LEN + 4 + META_NAME_LEN + 4 + META_SYMBOL_LEN + 4 + META_URI_LEN;
  const buf = Buffer.alloc(total);
  buf.writeUInt8(key, 0);
  let p = HEADER_LEN;
  buf.writeUInt32LE(META_NAME_LEN, p);
  p += 4;
  buf.write(name.padEnd(META_NAME_LEN, " "), p, "utf8");
  p += META_NAME_LEN;
  buf.writeUInt32LE(META_SYMBOL_LEN, p);
  p += 4;
  buf.write(symbol.padEnd(META_SYMBOL_LEN, " "), p, "utf8");
  p += META_SYMBOL_LEN;
  buf.writeUInt32LE(META_URI_LEN, p);
  p += 4;
  buf.write(uri.padEnd(META_URI_LEN, " "), p, "utf8");
  return buf;
}

function expectChallengeCode(fn, code) {
  try {
    fn();
    throw new Error("expected challenge error");
  } catch (err) {
    expect(err).toBeInstanceOf(ChallengeError);
    expect(err.code).toBe(code);
  }
}

describe("@munityclubs/coin-club-verify package boundary", () => {
  it("verifies a signed deployer challenge, token metadata, and name lock", async () => {
    const message = buildChallengeMessage({
      origin: "https://munity.club",
      coinMint: COIN_MINT,
      nonce: "nonce-1",
      issuedAt: "2026-05-18T00:00:00.000Z",
    });

    const connection = {
      getParsedAccountInfo: vi
        .fn()
        .mockResolvedValueOnce(mintAuthorityResponse(DEPLOYER))
        .mockResolvedValueOnce({ value: spl2022ParsedValue() }),
      getAccountInfo: vi.fn().mockResolvedValue(null),
      getSignaturesForAddress: vi.fn(),
      getTransaction: vi.fn(),
    };

    const result = await verifyCoinClubDeployer({
      coinMint: COIN_MINT,
      deployerWallet: DEPLOYER,
      challengeMessage: message,
      signatureBase64: signBase64(message),
      expectedClubName: "$MUNITY Holders",
      connection,
    });

    expect(result.verified).toBe(true);
    expect(result.evidence).toMatchObject({
      coinMint: COIN_MINT,
      deployerWallet: DEPLOYER,
      evidenceSource: "mint_authority",
      evidenceTxSig: null,
      tokenSymbol: "MUNITY",
      tokenMetadataSource: "spl2022_extension",
    });
    expect(connection.getSignaturesForAddress).not.toHaveBeenCalled();
  });

  it("rejects bad signatures before touching RPC", async () => {
    const connection = {
      getParsedAccountInfo: vi.fn(),
      getAccountInfo: vi.fn(),
      getSignaturesForAddress: vi.fn(),
      getTransaction: vi.fn(),
    };

    await expect(
      verifyCoinClubDeployer({
        coinMint: COIN_MINT,
        deployerWallet: DEPLOYER,
        challengeMessage: "message",
        signatureBase64: "not-valid",
        connection,
      }),
    ).rejects.toMatchObject({ code: "bad_signature" });

    expect(connection.getParsedAccountInfo).not.toHaveBeenCalled();
  });

  it("keeps the name-symbol impersonation defense in the package", async () => {
    const message = buildChallengeMessage({
      origin: "https://munity.club",
      coinMint: COIN_MINT,
      nonce: "nonce-2",
      issuedAt: "2026-05-18T00:00:00.000Z",
    });
    const connection = {
      getParsedAccountInfo: vi
        .fn()
        .mockResolvedValueOnce(mintAuthorityResponse(DEPLOYER))
        .mockResolvedValueOnce({ value: spl2022ParsedValue({ symbol: "BONK" }) }),
      getAccountInfo: vi.fn().mockResolvedValue(null),
      getSignaturesForAddress: vi.fn(),
      getTransaction: vi.fn(),
    };

    await expect(
      verifyCoinClubDeployer({
        coinMint: COIN_MINT,
        deployerWallet: DEPLOYER,
        challengeMessage: message,
        signatureBase64: signBase64(message),
        expectedClubName: "$MUNITY Holders",
        connection,
      }),
    ).rejects.toBeInstanceOf(CoinClubNameLockError);
  });

  it("exports low-level helpers needed by downstream apps", async () => {
    const message = buildChallengeMessage({
      origin: "https://example.com",
      coinMint: COIN_MINT,
      nonce: "nonce-3",
      issuedAt: "2026-05-18T00:00:00.000Z",
    });

    expect(
      verifyChallengeSignature({
        message,
        signatureBase64: signBase64(message),
        deployerWallet: DEPLOYER,
      }),
    ).toBe(true);
    expect(nameMatchesSymbol("$BONK Coin Club", "BONK")).toBe(true);
    expect(normalizeSymbol("$munity")).toBe("MUNITY");
  });

  it("creates and validates a mint-bound challenge payload", () => {
    const challenge = createDeployerChallenge({
      origin: "https://example.com",
      coinMint: COIN_MINT,
      subject: "user-123",
      nonce: "nonce-4",
      now: new Date("2026-05-18T00:00:00.000Z"),
      ttlMs: 10 * 60 * 1000,
    });

    expect(challenge.message).toContain(`Coin: ${COIN_MINT}`);
    expect(challenge.payload).toMatchObject({
      coinMint: COIN_MINT,
      nonce: "nonce-4",
      subject: "user-123",
      issuedAt: "2026-05-18T00:00:00.000Z",
    });
    expect(challenge.payload.exp).toBe(
      new Date("2026-05-18T00:10:00.000Z").getTime(),
    );

    const encoded = encodeChallengePayload(challenge.payload);
    const decoded = decodeChallengePayload(encoded);
    expect(
      validateDeployerChallenge({
        payload: decoded,
        coinMint: COIN_MINT,
        subject: "user-123",
        now: new Date("2026-05-18T00:09:59.000Z"),
      }),
    ).toEqual(challenge.payload);
  });

  it("rejects expired, wrong-mint, and wrong-subject challenge payloads", () => {
    const { payload } = createDeployerChallenge({
      origin: "https://example.com",
      coinMint: COIN_MINT,
      subject: "user-123",
      nonce: "nonce-5",
      now: new Date("2026-05-18T00:00:00.000Z"),
      ttlMs: 1000,
    });

    expectChallengeCode(
      () =>
        validateDeployerChallenge({
          payload,
          coinMint: COIN_MINT,
          subject: "user-123",
          now: new Date("2026-05-18T00:00:01.000Z"),
        }),
      "expired_challenge",
    );

    expectChallengeCode(
      () =>
        validateDeployerChallenge({
          payload,
          coinMint: DEPLOYER,
          subject: "user-123",
          now: new Date("2026-05-18T00:00:00.500Z"),
        }),
      "challenge_mismatch",
    );

    expectChallengeCode(
      () =>
        validateDeployerChallenge({
          payload,
          coinMint: COIN_MINT,
          subject: "user-456",
          now: new Date("2026-05-18T00:00:00.500Z"),
        }),
      "challenge_mismatch",
    );
  });

  it("rejects malformed encoded challenge payloads", () => {
    expect(() => decodeChallengePayload("not-json")).toThrow(ChallengeError);
    expect(() => encodeChallengePayload(null)).toThrow(ChallengeError);
    expectChallengeCode(
      () =>
        validateDeployerChallenge({
          payload: { coinMint: COIN_MINT, exp: Date.now() + 1000 },
          coinMint: COIN_MINT,
        }),
      "invalid_challenge",
    );
  });

  it("parses Metaplex metadata accounts without app aliases", () => {
    const parsed = parseMetadataAccount(
      buildMetadataAccountFixture({
        name: "Bonk Inu",
        symbol: "BONK",
        uri: "ipfs://bonk",
      }),
    );

    expect(parsed).toEqual({
      name: "Bonk Inu",
      symbol: "BONK",
      uri: "ipfs://bonk",
    });
  });

  it("falls back to transaction first signer for renounced mints", async () => {
    const earliestSig = "5VfYsKfPmoMzVQDgVQhM4mqJpZxqVqXLqXLqXLqXLqXLqXL";
    const connection = {
      getParsedAccountInfo: vi.fn().mockResolvedValue(mintAuthorityResponse(null)),
      getSignaturesForAddress: vi
        .fn()
        .mockResolvedValue([{ signature: earliestSig }]),
      getTransaction: vi.fn().mockResolvedValue({
        transaction: {
          message: {
            header: { numRequiredSignatures: 1 },
            staticAccountKeys: [new PublicKey(DEPLOYER)],
          },
        },
      }),
    };

    const out = await resolveDeployerWallet(COIN_MINT, { connection });
    expect(out).toMatchObject({
      deployerWallet: DEPLOYER,
      evidenceTxSig: earliestSig,
      source: "transaction_first_signer",
    });
  });

  it("keeps stable package error classes", () => {
    expect(() => normalizeSymbol("")).toThrow(TokenMetadataError);
    const err = new CoinClubVerifyError("example", "Example");
    expect(err.name).toBe("CoinClubVerifyError");
    expect(err.code).toBe("example");
  });
});
