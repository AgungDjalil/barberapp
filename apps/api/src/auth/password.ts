import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";

const SALT_BYTES = 16;
const HASH_BYTES = 32;
const SCRYPT_N = 16384;
const VERSION = "s1";

function scrypt(
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number },
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keylen, options, (err, derivedKey) => {
      if (err !== null) {
        reject(err);
      } else {
        resolve(derivedKey);
      }
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const hash = await scrypt(password, salt, HASH_BYTES, { N: SCRYPT_N });
  return `${VERSION}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== VERSION) {
    return false;
  }
  const saltHex = parts[1];
  const hashHex = parts[2];
  if (saltHex === undefined || hashHex === undefined) {
    return false;
  }

  const salt = Buffer.from(saltHex, "hex");
  const expectedHash = Buffer.from(hashHex, "hex");

  if (salt.length !== SALT_BYTES || expectedHash.length !== HASH_BYTES) {
    return false;
  }

  const actualHash = await scrypt(password, salt, expectedHash.length, {
    N: SCRYPT_N,
  });
  return timingSafeEqual(actualHash, expectedHash);
}
