import { CoinClubNameLockError } from "./errors.js";

export function nameMatchesSymbol(name, symbol) {
  if (typeof name !== "string" || typeof symbol !== "string") return false;
  const trimmedName = name.trim();
  const sym = symbol.trim().toUpperCase();
  if (!sym) return false;

  const prefix = "$" + sym;
  const upperName = trimmedName.toUpperCase();
  if (!upperName.startsWith(prefix)) return false;
  if (upperName.length === prefix.length) return true;
  return /\s/.test(upperName.charAt(prefix.length));
}

export function assertNameMatchesSymbol(name, symbol) {
  if (typeof symbol !== "string" || !symbol.trim()) {
    throw new CoinClubNameLockError(
      "missing_symbol",
      "Coin Club name lock requires a verified on-chain symbol",
    );
  }
  if (typeof name !== "string" || !name.trim()) {
    throw new CoinClubNameLockError(
      "missing_name",
      "Coin Club name is required",
    );
  }
  if (!nameMatchesSymbol(name, symbol)) {
    const sym = symbol.trim().toUpperCase();
    throw new CoinClubNameLockError(
      "prefix_mismatch",
      `Coin Club name must start with "$${sym}". Try "$${sym} Coin Club" or "$${sym} Holders".`,
    );
  }
}
