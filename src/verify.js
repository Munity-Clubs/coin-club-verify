import { createSolanaConnection } from "./connection.js";
import { resolveDeployerWallet } from "./deployerLookup.js";
import { CoinClubVerifyError } from "./errors.js";
import { assertNameMatchesSymbol } from "./nameLock.js";
import { resolveTokenSymbol } from "./tokenMetadata.js";
import { verifyChallengeSignature } from "./challenge.js";

export async function verifyCoinClubDeployer({
  coinMint,
  deployerWallet,
  challengeMessage,
  signatureBase64,
  expectedClubName,
  connection,
  rpcUrl,
  commitment,
} = {}) {
  const signatureOk = verifyChallengeSignature({
    message: challengeMessage,
    signatureBase64,
    deployerWallet,
  });
  if (!signatureOk) {
    throw new CoinClubVerifyError("bad_signature", "Bad signature");
  }

  const conn = createSolanaConnection({ connection, rpcUrl, commitment });
  const lookup = await resolveDeployerWallet(coinMint, { connection: conn });
  if (lookup.deployerWallet !== deployerWallet) {
    throw new CoinClubVerifyError(
      "not_deployer",
      "Signing wallet is not the coin's deployer",
    );
  }

  const tokenMetadata = await resolveTokenSymbol(coinMint, { connection: conn });
  if (expectedClubName !== undefined) {
    assertNameMatchesSymbol(expectedClubName, tokenMetadata.symbol);
  }

  return {
    verified: true,
    evidence: {
      coinMint,
      deployerWallet: lookup.deployerWallet,
      evidenceSource: lookup.source,
      evidenceTxSig: lookup.evidenceTxSig,
      tokenSymbol: tokenMetadata.symbol,
      tokenMetadataSource: tokenMetadata.metadataSource,
      verifiedAt: new Date().toISOString(),
    },
    lookup,
    tokenMetadata,
  };
}
