export class DeployerLookupError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "DeployerLookupError";
  }
}

export class TokenMetadataError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "TokenMetadataError";
  }
}

export class CoinClubNameLockError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "CoinClubNameLockError";
  }
}

export class CoinClubVerifyError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "CoinClubVerifyError";
  }
}

export class ChallengeError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "ChallengeError";
  }
}
