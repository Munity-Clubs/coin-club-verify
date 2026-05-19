import { PublicKey } from "@solana/web3.js";

import {
  SIGNATURES_PAGE_SIZE,
  SIGNATURE_PAGINATION_MAX_PAGES,
} from "./constants.js";
import { createSolanaConnection } from "./connection.js";
import { DeployerLookupError } from "./errors.js";

function toBase58(value) {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (typeof value.toBase58 === "function") return value.toBase58();
  return null;
}

/**
 * Resolve the wallet that can credibly claim deployer/authority status for a
 * Solana SPL mint.
 *
 * The live mint authority wins when present. For renounced/null-authority
 * mints, the resolver pages to the earliest known mint-address transaction and
 * returns that transaction's first signer.
 */
export async function resolveDeployerWallet(
  coinMint,
  {
    connection,
    rpcUrl,
    commitment,
    paginationLimit = SIGNATURES_PAGE_SIZE,
    maxPages = SIGNATURE_PAGINATION_MAX_PAGES,
  } = {},
) {
  if (!coinMint || typeof coinMint !== "string") {
    throw new DeployerLookupError(
      "invalid_input",
      "coinMint must be a base58 string",
    );
  }

  let mintPubkey;
  try {
    mintPubkey = new PublicKey(coinMint);
  } catch {
    throw new DeployerLookupError(
      "invalid_input",
      "coinMint is not a valid base58 public key",
    );
  }

  const conn = createSolanaConnection({ connection, rpcUrl, commitment });
  const accountInfo = await conn.getParsedAccountInfo(mintPubkey);
  const parsed = accountInfo?.value?.data?.parsed;
  if (!parsed || parsed.type !== "mint") {
    throw new DeployerLookupError(
      "not_a_mint",
      "Address is not an initialized SPL mint",
    );
  }

  const mintAuthority = parsed.info?.mintAuthority || null;
  if (mintAuthority) {
    return {
      deployerWallet: String(mintAuthority),
      evidenceTxSig: null,
      source: "mint_authority",
      capturedAt: new Date().toISOString(),
    };
  }

  let earliestSig = null;
  let before;
  let pagesRemaining = maxPages;
  while (pagesRemaining-- > 0) {
    const sigs = await conn.getSignaturesForAddress(mintPubkey, {
      limit: paginationLimit,
      before,
    });
    if (!sigs || sigs.length === 0) break;
    earliestSig = sigs[sigs.length - 1].signature;
    if (sigs.length < paginationLimit) break;
    before = earliestSig;
  }

  if (!earliestSig) {
    throw new DeployerLookupError(
      "cannot_resolve_deployer",
      "Mint authority is null and no transaction history is available for this mint",
    );
  }

  const tx = await conn.getTransaction(earliestSig, {
    maxSupportedTransactionVersion: 0,
  });
  if (!tx) {
    throw new DeployerLookupError(
      "cannot_resolve_deployer",
      "Mint-creation tx not retrievable from RPC",
    );
  }

  const message = tx.transaction?.message;
  const accountKeys = message?.staticAccountKeys || message?.accountKeys;
  if (!accountKeys || accountKeys.length === 0) {
    throw new DeployerLookupError(
      "cannot_resolve_deployer",
      "Mint-creation tx has no accountKeys",
    );
  }

  const numSigners = message?.header?.numRequiredSignatures;
  if (!numSigners || numSigners < 1) {
    throw new DeployerLookupError(
      "cannot_resolve_deployer",
      "Mint-creation tx has no signers",
    );
  }

  const firstSigner = toBase58(accountKeys[0]);
  if (!firstSigner) {
    throw new DeployerLookupError(
      "cannot_resolve_deployer",
      "First signer key not extractable from tx",
    );
  }

  return {
    deployerWallet: firstSigner,
    evidenceTxSig: earliestSig,
    source: "transaction_first_signer",
    capturedAt: new Date().toISOString(),
  };
}

export const deployerLookup = resolveDeployerWallet;
