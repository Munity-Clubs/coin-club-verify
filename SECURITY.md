# Security Policy

## Reporting a Vulnerability

If you believe you have found a security vulnerability in `@munityclubs/coin-club-verify`, please report it privately by emailing **`security@munity.club`**.

Please do **not** open public GitHub issues for suspected security vulnerabilities. The maintainers monitor `security@munity.club` and will route reports to the engineering owner.

## Response Targets

- **First acknowledgment**: within 48 hours of receipt
- **Substantive response with triage outcome**: within 5 business days
- **Coordinated-disclosure default window**: 90 days from report to public disclosure or first patch release, whichever is sooner. Adjusted case-by-case with the reporter.

## In-Scope Surface

- Signature-challenge correctness (replay, TTL bypass, nonce reuse, payload-encoding divergence)
- Deployer-resolution invariants (`mintAuthority` read, renounced-mint `getSignaturesForAddress` traversal, multisig deployers, freeze-authority-only mints, paged-signature exhaustion)
- Token-symbol resolution (Metaplex on-chain metadata, SPL Token-2022 metadata extensions) and name-symbol lock (homoglyph / ZWJ / emoji-substitution defenses)
- Nonce-store interface contract and the documented security guarantees integrators must satisfy
- Multi-RPC quorum verification path (v0.2+)
- Composite `verifyCoinClubDeployer(...)` result invariants

See `docs/SECURITY-THREAT-MODEL.md` for the full threat enumeration with severities and v0.1 → v0.2 deltas.

## Out of Scope

- Application-layer vulnerabilities in projects integrating this package
- RPC provider availability or correctness beyond the multi-RPC quorum mitigation
- Wallet-adapter implementation bugs (signing UX is integrator-side)
- Transitive-dependency issues that already have published advisories
- Network-level attacks (DNS, BGP, TLS downgrade) — handled by the Solana network and the integrator's transport layer
- Phishing or social engineering against end users

## Supported Versions

The latest published minor version on the `main` branch is supported. Previous minor versions receive security patches for **90 days** after a new minor ships. Patch releases are tagged and announced in `CHANGELOG.md`.

## Public Audit Status

A third-party security audit of v0.2 is planned (target ship: September 2026) contingent on grant funding from the Solana Foundation Standard program. Audit findings will be published in the `audits/` directory of this repository before v0.2 is released to npm.

## Disclosure Acknowledgments

Researchers who report valid vulnerabilities under this policy are credited in the corresponding release notes and, with their permission, in this `SECURITY.md` after disclosure.

## Contact

**`security@munity.club`**

Munity maintains `security@munity.club` as the dedicated channel for vulnerability reports across all `@munityclubs/*` packages. PGP key publication is on the v0.2 roadmap; until then, please treat reports as transport-encrypted-in-flight only.
