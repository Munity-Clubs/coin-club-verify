import { PublicKey } from "@solana/web3.js";

import { METADATA_PROGRAM_ID } from "./constants.js";
import { createSolanaConnection } from "./connection.js";
import { TokenMetadataError } from "./errors.js";

const MAX_NAME_LEN = 32;
const MAX_SYMBOL_LEN = 10;
const MAX_URI_LEN = 200;

const METADATA_HEADER_OFFSET = 1 + 32 + 32;
const METADATA_KEY_V1 = 4;

const SYMBOL_PATTERN = /^[A-Z0-9]{1,10}$/;

const CHAR_NULL = 0;
const CHAR_SPACE = 32;

export function deriveMetadataPda(mintPk) {
  const [pda] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("metadata", "utf8"),
      METADATA_PROGRAM_ID.toBuffer(),
      mintPk.toBuffer(),
    ],
    METADATA_PROGRAM_ID,
  );
  return pda;
}

function stripPuffPadding(raw) {
  let end = raw.length;
  while (end > 0) {
    const code = raw.charCodeAt(end - 1);
    if (code === CHAR_NULL || code === CHAR_SPACE) {
      end -= 1;
    } else {
      break;
    }
  }
  return raw.slice(0, end);
}

function readPuffedString(buf, offset, maxLen) {
  if (offset + 4 > buf.length) {
    throw new TokenMetadataError("malformed", "Truncated metadata account");
  }
  const len = buf.readUInt32LE(offset);
  if (len > maxLen || offset + 4 + len > buf.length) {
    throw new TokenMetadataError(
      "malformed",
      `Invalid string length ${len} (max ${maxLen})`,
    );
  }
  const raw = buf.slice(offset + 4, offset + 4 + len).toString("utf8");
  return { value: stripPuffPadding(raw), end: offset + 4 + len };
}

export function parseMetadataAccount(data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  if (buf.length < METADATA_HEADER_OFFSET + 12) {
    throw new TokenMetadataError("malformed", "Metadata account too short");
  }
  const key = buf.readUInt8(0);
  if (key !== METADATA_KEY_V1) {
    throw new TokenMetadataError(
      "malformed",
      `Unexpected metadata key discriminator ${key}`,
    );
  }
  const nameRes = readPuffedString(buf, METADATA_HEADER_OFFSET, MAX_NAME_LEN);
  const symbolRes = readPuffedString(buf, nameRes.end, MAX_SYMBOL_LEN);
  const uriRes = readPuffedString(buf, symbolRes.end, MAX_URI_LEN);
  return { name: nameRes.value, symbol: symbolRes.value, uri: uriRes.value };
}

export function normalizeSymbol(rawSymbol) {
  if (typeof rawSymbol !== "string") {
    throw new TokenMetadataError("empty_symbol", "Empty token symbol");
  }
  let s = rawSymbol.trim();
  if (s.startsWith("$")) s = s.slice(1);
  s = s.trim().toUpperCase();
  if (!s) {
    throw new TokenMetadataError("empty_symbol", "Empty token symbol");
  }
  if (!SYMBOL_PATTERN.test(s)) {
    throw new TokenMetadataError(
      "invalid_symbol",
      `Token symbol must be ASCII alphanumeric (got "${rawSymbol}")`,
    );
  }
  return s;
}

export function extractSpl2022TokenMetadata(parsedValue) {
  const data = parsedValue?.data;
  if (!data || typeof data !== "object") return null;
  if (data.program !== "spl-token-2022") return null;
  const extensions = data.parsed?.info?.extensions;
  if (!Array.isArray(extensions)) return null;
  const tm = extensions.find(
    (ext) => ext && ext.extension === "tokenMetadata" && ext.state,
  );
  if (!tm) return null;
  return {
    rawSymbol: typeof tm.state.symbol === "string" ? tm.state.symbol : "",
    name: typeof tm.state.name === "string" ? tm.state.name : "",
    uri: typeof tm.state.uri === "string" ? tm.state.uri : "",
  };
}

export async function resolveTokenSymbol(
  coinMint,
  { connection, rpcUrl, commitment } = {},
) {
  if (!coinMint || typeof coinMint !== "string") {
    throw new TokenMetadataError(
      "invalid_input",
      "coinMint must be a base58 string",
    );
  }

  let mintPk;
  try {
    mintPk = new PublicKey(coinMint);
  } catch {
    throw new TokenMetadataError(
      "invalid_input",
      "coinMint is not a valid base58 public key",
    );
  }

  const conn = createSolanaConnection({ connection, rpcUrl, commitment });
  const metadataPda = deriveMetadataPda(mintPk);
  let info;
  try {
    info = await conn.getAccountInfo(metadataPda);
  } catch (err) {
    throw new TokenMetadataError(
      "rpc_failed",
      `Failed to read metadata account: ${err?.message || err}`,
    );
  }

  if (info && info.data && info.data.length > 0) {
    const parsed = parseMetadataAccount(info.data);
    return {
      symbol: normalizeSymbol(parsed.symbol),
      rawSymbol: parsed.symbol,
      name: parsed.name,
      uri: parsed.uri,
      metadataSource: "metaplex_pda",
    };
  }

  let parsedMint;
  try {
    parsedMint = await conn.getParsedAccountInfo(mintPk, "confirmed");
  } catch (err) {
    throw new TokenMetadataError(
      "rpc_failed",
      `Failed to read mint account: ${err?.message || err}`,
    );
  }

  const spl2022 = extractSpl2022TokenMetadata(parsedMint?.value);
  if (spl2022) {
    return {
      symbol: normalizeSymbol(spl2022.rawSymbol),
      rawSymbol: spl2022.rawSymbol,
      name: spl2022.name,
      uri: spl2022.uri,
      metadataSource: "spl2022_extension",
    };
  }

  throw new TokenMetadataError(
    "no_metadata",
    "No on-chain token metadata for this mint",
  );
}

export const fetchMintSymbol = resolveTokenSymbol;
