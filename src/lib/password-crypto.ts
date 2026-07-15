import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const algorithm = "scrypt";
const version = "v1";
const cost = 32_768;
const blockSize = 8;
const parallelization = 3;
const keyLength = 32;
const saltLength = 16;
const maxMemory = 64 * 1024 * 1024;
const maximumPasswordBytes = 512;

export async function hashPassword(password: string): Promise<string> {
  const normalizedPassword = password.normalize("NFC");
  assertPasswordSize(normalizedPassword);
  const salt = randomBytes(saltLength);
  const derivedKey = await deriveKey(normalizedPassword, salt);
  return encodePasswordHash(salt, derivedKey);
}

export async function verifyPassword(password: string, encodedHash: string): Promise<boolean> {
  const normalizedPassword = password.normalize("NFC");
  if (Buffer.byteLength(normalizedPassword, "utf8") > maximumPasswordBytes) {
    return false;
  }
  const parsed = parsePasswordHash(encodedHash);
  if (!parsed) {
    return false;
  }
  const actualKey = await deriveKey(normalizedPassword, parsed.salt);
  return timingSafeEqual(actualKey, parsed.derivedKey);
}

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      keyLength,
      { N: cost, r: blockSize, p: parallelization, maxmem: maxMemory },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(derivedKey);
      },
    );
  });
}

function encodePasswordHash(salt: Buffer, derivedKey: Buffer): string {
  return [
    algorithm,
    version,
    String(cost),
    String(blockSize),
    String(parallelization),
    salt.toString("base64url"),
    derivedKey.toString("base64url"),
  ].join(":");
}

function parsePasswordHash(
  encodedHash: string,
): { salt: Buffer; derivedKey: Buffer } | undefined {
  const [
    storedAlgorithm,
    storedVersion,
    storedCost,
    storedBlockSize,
    storedParallelization,
    salt,
    key,
    extra,
  ] = encodedHash.split(":");
  if (
    extra !== undefined ||
    storedAlgorithm !== algorithm ||
    storedVersion !== version ||
    storedCost !== String(cost) ||
    storedBlockSize !== String(blockSize) ||
    storedParallelization !== String(parallelization)
  ) {
    return undefined;
  }

  try {
    const decodedSalt = Buffer.from(salt, "base64url");
    const decodedKey = Buffer.from(key, "base64url");
    if (decodedSalt.length !== saltLength || decodedKey.length !== keyLength) {
      return undefined;
    }
    return { salt: decodedSalt, derivedKey: decodedKey };
  } catch {
    return undefined;
  }
}

function assertPasswordSize(password: string): void {
  if (Buffer.byteLength(password, "utf8") > maximumPasswordBytes) {
    throw new Error("Password is too long");
  }
}
