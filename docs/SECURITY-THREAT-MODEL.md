# Security Threat Model — `@munityclubs/coin-club-verify`

> **Scope:** v0.1 (published) and v0.2 (target September 2026)
> **Audience:** external security auditors, integrators, security researchers
> **Last updated:** 2026-05-19
> **Disclosure contact:** `security@munity.club` — see [`SECURITY.md`](../SECURITY.md)

---

## 1. Package Purpose

`@munityclubs/coin-club-verify` is a Solana-native trust primitive that verifies a community's claim to a specific SPL token. The package composes three on-chain checks into a single verifiable result:

1. **Deployer resolution** — resolve the wallet that originally deployed the SPL mint.
2. **Signature challenge** — challenge that wallet to sign a TTL-bound message tying it to a specific community context.
3. **Symbol-name lock** — enforce that the community name starts with `$<SYMBOL>` followed by a word boundary, defeating impersonation by clone communities.

The output is an on-product signature that wallets, marketplaces, and other apps can trust as evidence that a community is operated by the actual deployer of the underlying token.

## 2. Trust Boundaries

| Boundary | Trusted | Untrusted |
|---|---|---|
| RPC layer | Solana mainnet validator network (cryptographically signed responses) | Individual RPC providers (can be offline, throttle, or return stale data) |
| Caller layer | Server-side integration code that owns the nonce-store reference | Client-side wallet signatures, community name strings, mint addresses, any caller-supplied input |
| Storage layer | Nonce-store implementation that satisfies the documented interface contract | Any caller-provided nonce values; any nonce-store impl that has not been reviewed against the contract |
| Cryptography | ed25519 via `tweetnacl`, SHA-256 via the platform crypto provider | Any non-canonical encoding of the challenge payload |
| Metadata layer | Metaplex Token Metadata Program PDAs; SPL Token-2022 metadata extension | Off-chain mirrors or cached metadata snapshots |

## 3. Assets to Protect

- The integrity of "this wallet deployed this token" — the **deployer-resolution result**.
- The integrity of "this wallet signed this challenge at this time" — the **signature-challenge result**.
- The integrity of "this community is the official community for this token" — the **composite `verifyCoinClubDeployer(...)` result**.
- The TTL and single-use guarantees of the **nonce-store interface** — preventing replay across windows and across distinct verification flows.

## 4. Adversaries

| ID | Adversary | Capability | Goal |
|---|---|---|---|
| A1 | Impersonator | Low | Spin up a clone community with a similar-looking name + symbol; rely on users not checking the badge. |
| A2 | Symbol-collision attacker | Medium | Craft homoglyph / ZWJ / emoji-substitution variants of a target symbol to defeat name-symbol matching. |
| A3 | Replay attacker | Medium | Capture a valid signed challenge and reuse it after the nonce window closes or in a different context. |
| A4 | Stale-RPC adversary | Medium | Submit a verification request against an RPC node that has not yet observed a recent mint-authority change or signature. |
| A5 | Compromised-RPC adversary | High | Operate or compromise a single RPC node to return forged on-chain data. Mitigated in v0.2 via multi-RPC quorum. |
| A6 | Compromised-nonce-store adversary | High | Read or modify nonces in the integrator's TTL store. Out of scope for this package; addressed via interface-contract guarantees in `README.md`. |
| A7 | Signature-forgery cryptographer | Critical (theoretical) | Forge an ed25519 signature for an arbitrary message. Out of scope — would break the underlying primitive. |

## 5. Threats

Each threat lists the mitigation in v0.1 (currently published) and the hardening planned for v0.2 (target September 2026, gated on grant funding for the Sec3 audit).

| # | Threat | Severity | Adversary | Mitigation in v0.1 | Hardening in v0.2 |
|---|---|---|---|---|---|
| T1 | Challenge replay (same nonce, different context) | High | A3 | Nonce single-use enforcement + TTL window via the nonce-store interface | Same; publish documented test vectors that any nonce-store impl must pass |
| T2 | Signature forgery | Critical | A7 | ed25519 verify via `tweetnacl.sign.detached.verify`; deterministic payload encoding | Same; published test-vector pack covering edge cases |
| T3 | Deployer impersonation via `mintAuthority` race | High | A4, A5 | Read `mintAuthority` at challenge-issuance time; re-verify it still matches at signature-verification time | Multi-RPC quorum (≥2 of 3 providers agree) to reduce single-RPC stale-data risk |
| T4 | Renounced-mint deployer ambiguity | High | A1 | `getSignaturesForAddress` traversal to earliest signer; documented edge limits | Helius paid-tier signature-paging fast path for high-volume mints; deterministic tie-breaking rules |
| T5 | Multisig-deployer ambiguity | Medium | A1 | Surface the multisig pubkey as the deployer; integrator is expected to handle multisig UX | Documented multisig-aware verify path with reference example |
| T6 | Freeze-authority-only mint mis-resolution | Medium | A1 | Documented edge case; integrators are recommended to reject this class pending further review | Explicit handler with named return code so integrators can branch deterministically |
| T7 | Symbol-impersonation (homoglyph, ZWJ, emoji-substitution) | High | A2 | Regex baseline + word-boundary check | Unicode NFKC normalization + Unicode confusables mapping + ZWJ stripping + emoji-class filter |
| T8 | Name-symbol mismatch via Token-2022 metadata extension drift | Medium | A2 | Read both Metaplex PDA and Token-2022 metadata extension; prefer Token-2022 when present | Explicit precedence rules documented; deterministic merge of the two metadata sources |
| T9 | RPC stale-data attack | High | A5 | Single-RPC limitation acknowledged in README and surfaced via integrator-visible return codes | Multi-RPC quorum (Helius + QuickNode + Alchemy in parallel; ≥2 of 3 agreement required) |
| T10 | Nonce-store implementation weakness | High | A6 | Pluggable interface; reference cookie-store impl is `httpOnly` + TTL-bound | Interface contract documented with required guarantees + integrator test harness for self-certification |
| T11 | Composite-result misuse (caller trusts a partial result) | Medium | A1, A3 | `verifyCoinClubDeployer(...)` returns a structured object with explicit pass/fail per check; README warns against partial-result use | Type-system enforcement (TypeScript) of the composite-result contract |

## 6. Out of Scope

- Application-layer vulnerabilities in projects integrating this package
- RPC provider availability or correctness beyond the multi-RPC quorum mitigation
- Wallet-adapter implementation bugs (signing UX is integrator-side)
- Issues in transitive dependencies that already have published advisories
- Network-level attacks (DNS, BGP, TLS downgrade) — handled by the Solana network and the integrator's transport layer
- Phishing or social engineering against end users
- Underlying ed25519 / SHA-256 primitive breaks (treated as A7; out of scope)
- Wallet private-key compromise (out of scope — the package verifies what a wallet signs, not how the wallet is secured)

## 7. v0.1 → v0.2 Audit Surface

| Surface | v0.1 state | v0.2 target | Audit priority |
|---|---|---|---|
| Signature-challenge flow | JavaScript with JSDoc types | Full TypeScript port | High |
| Deployer resolution | Single-RPC | Multi-RPC quorum (Helius + QuickNode + Alchemy) | High |
| Symbol-match defenses | Regex baseline | Unicode-aware + confusables mapping + ZWJ + emoji-class filter | High |
| Nonce-store interface | Documented contract | Documented + integrator test harness | Medium |
| Multisig deployer handling | Surface only | Reference example | Medium |
| Devnet / testnet support | Mainnet only | First-class devnet + testnet | Low |
| Composite-result API | Structured return | TypeScript-enforced contract | Medium |

## 8. Integrator Responsibilities

Adopters of `@munityclubs/coin-club-verify` are responsible for the following. These are tracked here so audit firms can scope what the package guarantees vs what it delegates:

- Use a nonce-store implementation that satisfies the documented TTL + single-use guarantees.
- Validate the verification result on the **server side**, not in client-side code.
- Treat community-name strings as **untrusted input** — never echo without sanitization, never reuse without re-verification.
- Re-verify the composite result if `mintAuthority` or token symbol can change mid-flow.
- Handle multisig deployers **explicitly** in the consuming application.
- Surface partial-result fields to end users with intent — do not collapse them into a single boolean if any check has failed.

## 9. Versioning and Disclosure

- Audit reports and disclosed-and-patched security findings are published in the `audits/` directory of this repository after coordinated-disclosure timelines complete.
- The Sec3 audit of v0.2 will be published in this directory **before v0.2 is released to npm**.
- Disclosure timelines and acknowledgments are governed by [`SECURITY.md`](../SECURITY.md).

## 10. Contact

`security@munity.club` — see [`SECURITY.md`](../SECURITY.md) for the full disclosure process.
