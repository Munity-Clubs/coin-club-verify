import { PublicKey } from "@solana/web3.js";

export const DEFAULT_SOLANA_RPC_URL = "https://api.mainnet-beta.solana.com";
export const DEFAULT_COMMITMENT = "confirmed";
export const DEFAULT_CHALLENGE_TTL_MS = 10 * 60 * 1000;

// Solana RPC's getSignaturesForAddress hard caps at 1000 per call.
export const SIGNATURES_PAGE_SIZE = 1000;
export const SIGNATURE_PAGINATION_MAX_PAGES = 50;

export const METADATA_PROGRAM_ID_STRING =
  "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s";
export const METADATA_PROGRAM_ID = new PublicKey(METADATA_PROGRAM_ID_STRING);
