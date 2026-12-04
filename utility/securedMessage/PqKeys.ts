import { hkdf } from '@noble/hashes/hkdf';
import { sha512 } from '@noble/hashes/sha2';
import { ml_kem1024 } from '@noble/post-quantum/ml-kem.js';
import { ml_dsa87 } from '@noble/post-quantum/ml-dsa.js';

/*
  Post-quantum halves of the hybrid scheme (ML-KEM-1024 + X25519 for key
  wrapping, ML-DSA-87 + Ed25519 for message signatures). Category 5 on
  purpose: see documentation/pqc-remediation.md. Change the algorithm here
  and the sizes below follow it.

  Both PQ key pairs are derived from the 32-byte X25519 identity secret, the
  same way MessageSigning.ts derives the Ed25519 key, so nothing new is stored
  and every device that holds the identity key (pairing, QR, vault backup)
  has the PQ keys too.
*/

export const KEM = ml_kem1024;
export const DSA = ml_dsa87;

// Checked against KEM.lengths / DSA.lengths in PostQuantum.test.ts.
export const KEM_PUBLIC_KEY_BYTES = 1568;
export const KEM_CIPHERTEXT_BYTES = 1568;
export const DSA_PUBLIC_KEY_BYTES = 2592;
export const DSA_SIGNATURE_BYTES = 4627;

const KEM_INFO = 'sd-chat/kem-mlkem1024/v1';
const DSA_INFO = 'sd-chat/signing-mldsa87/v1';
const encoder = new TextEncoder();

export type PqKeyPair = { publicKey: Uint8Array; secretKey: Uint8Array };

function derive(identitySecret: Uint8Array, info: string, seedBytes: number, keygen: (seed: Uint8Array) => PqKeyPair) {
  if (identitySecret.length !== 32) {
    throw new Error('The identity secret key must be 32 bytes');
  }
  const seed = hkdf(sha512, identitySecret, undefined, encoder.encode(info), seedBytes);
  try {
    return keygen(seed);
  } finally {
    seed.fill(0);
  }
}

export function deriveKemKeyPair(identitySecret: Uint8Array): PqKeyPair {
  return derive(identitySecret, KEM_INFO, 64, (seed) => KEM.keygen(seed));
}

export function deriveDsaKeyPair(identitySecret: Uint8Array): PqKeyPair {
  return derive(identitySecret, DSA_INFO, 32, (seed) => DSA.keygen(seed));
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

/**
 * The hybrid combiner: HKDF-SHA512(ss_x || ss_k || ct || kem_pk, info).
 * Binding the ciphertext and the recipient's KEM key means neither can be
 * swapped without changing the key. Secure if either shared secret is.
 */
export function hybridKey(
  x25519Secret: Uint8Array,
  kemSecret: Uint8Array,
  kemCiphertext: Uint8Array,
  kemPublicKey: Uint8Array,
  info: string
): Uint8Array {
  const ikm = concat(x25519Secret, kemSecret, kemCiphertext, kemPublicKey);
  try {
    return hkdf(sha512, ikm, undefined, encoder.encode(info), 32);
  } finally {
    ikm.fill(0);
  }
}
