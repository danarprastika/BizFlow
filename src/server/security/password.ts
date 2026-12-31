import crypto from 'node:crypto';
import { hash, verify, type Options } from '@node-rs/argon2';

// OWASP recommended Argon2id baseline parameters (19 MiB, t=2, p=1)
// Note: algorithm 2 corresponds to Algorithm.Argon2id in @node-rs/argon2
// (avoiding ambient const enum access under TypeScript isolatedModules).
const ARGON2ID_OPTIONS: Options = {
  algorithm: 2 as Options['algorithm'],
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

let cachedDummyHash: Promise<string> | null = null;

function getDummyHash(): Promise<string> {
  if (!cachedDummyHash) {
    cachedDummyHash = hash(crypto.randomBytes(24).toString('base64url'), ARGON2ID_OPTIONS);
  }
  return cachedDummyHash;
}

/**
 * Hashes a password with Argon2id (never stores or returns plaintext).
 */
export async function hashPassword(plaintext: string): Promise<string> {
  if (!plaintext || typeof plaintext !== 'string') {
    throw new Error('Password tidak valid untuk proses hashing.');
  }
  return hash(plaintext, ARGON2ID_OPTIONS);
}

/**
 * Verifies a plaintext password against a stored Argon2id hash.
 * Always fails closed (returns false) on malformed hashes or errors.
 */
export async function verifyPassword(storedHash: string, plaintext: string): Promise<boolean> {
  if (!storedHash || !plaintext || !storedHash.startsWith('$argon2id$')) {
    return false;
  }
  try {
    return await verify(storedHash, plaintext);
  } catch {
    return false;
  }
}

/**
 * Consumes comparable Argon2id CPU/memory time when an email does not exist,
 * reducing user-enumeration timing differences on login.
 */
export async function consumeDummyPasswordVerify(plaintext: string): Promise<void> {
  const dummy = await getDummyHash();
  await verifyPassword(dummy, plaintext || 'placeholder');
}
