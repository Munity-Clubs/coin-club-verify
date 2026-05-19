import { Connection } from "@solana/web3.js";

import { DEFAULT_COMMITMENT, DEFAULT_SOLANA_RPC_URL } from "./constants.js";

export function createSolanaConnection({
  connection,
  rpcUrl = DEFAULT_SOLANA_RPC_URL,
  commitment = DEFAULT_COMMITMENT,
} = {}) {
  if (connection) return connection;
  return new Connection(rpcUrl, commitment);
}
