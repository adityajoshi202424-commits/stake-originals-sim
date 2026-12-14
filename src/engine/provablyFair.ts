import { getMultipliers, RiskLevel, roundCurrency, RowCount } from './plinkoMath';

/**
 * Pure TypeScript FIPS 180-4 SHA-256 & RFC 2104 HMAC-SHA256 implementation.
 * Matches Stake Originals Provably Fair byte generator synchronously in browser & Node
 * for BOTH Plinko (all 36 tables) and Mines (exact 25-tile Fisher-Yates mine placement).
 */

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const textEncoder = new TextEncoder();

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

export function sha256Bytes(data: Uint8Array): Uint8Array {
  const len = data.length;
  const bitLen = len * 8;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[len] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

export function hmacSha256Bytes(keyStr: string, msgStr: string): Uint8Array {
  let key = textEncoder.encode(keyStr);
  if (key.length > 64) {
    key = sha256Bytes(key);
  }
  const keyBlock = new Uint8Array(64);
  keyBlock.set(key);

  const oKeyPad = new Uint8Array(64);
  const iKeyPad = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    oKeyPad[i] = keyBlock[i] ^ 0x5c;
    iKeyPad[i] = keyBlock[i] ^ 0x36;
  }

  const msg = textEncoder.encode(msgStr);
  const innerInput = new Uint8Array(64 + msg.length);
  innerInput.set(iKeyPad, 0);
  innerInput.set(msg, 64);
  const innerHash = sha256Bytes(innerInput);

  const outerInput = new Uint8Array(64 + 32);
  outerInput.set(oKeyPad, 0);
  outerInput.set(innerHash, 64);
  return sha256Bytes(outerInput);
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function sha256Hex(input: string): string {
  return bytesToHex(sha256Bytes(textEncoder.encode(input)));
}

export function hmacSha256Hex(key: string, message: string): string {
  return bytesToHex(hmacSha256Bytes(key, message));
}

export function generateRandomSeed(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytesToHex(bytes);
}

/**
 * Generates `count` Stake Provably Fair uniform floats in [0, 1) from
 * HMAC_SHA256(serverSeed, `${clientSeed}:${nonce}:${cursor}`), 4 bytes per float.
 */
export function generateStakeFloats(
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  count: number
): number[] {
  const bytesNeeded = count * 4;
  const allBytes = new Uint8Array(Math.ceil(bytesNeeded / 32) * 32);

  let cursor = 0;
  let offset = 0;
  while (offset < bytesNeeded) {
    const hashBytes = hmacSha256Bytes(serverSeed, `${clientSeed}:${nonce}:${cursor}`);
    allBytes.set(hashBytes, offset);
    offset += 32;
    cursor += 1;
  }

  const floats: number[] = [];
  for (let i = 0; i < count; i++) {
    const b0 = allBytes[i * 4];
    const b1 = allBytes[i * 4 + 1];
    const b2 = allBytes[i * 4 + 2];
    const b3 = allBytes[i * 4 + 3];
    floats.push(
      b0 / 256 +
        b1 / 65536 +
        b2 / 16777216 +
        b3 / 4294967296
    );
  }
  return floats;
}

export interface PlinkoDropOutcome {
  /** Array of 0 (Left) or 1 (Right) choices, length = rows */
  path: readonly (0 | 1)[];
  /** Landing bucket index from 0 (far left) to rows (far right) */
  bucketIndex: number;
  multiplier: number;
  betAmount: number;
  payout: number;
  profit: number;
  rows: RowCount;
  risk: RiskLevel;
  nonce: number;
}

/**
 * Stake Originals exact Provably Fair Plinko outcome generator.
 */
export function generateStakePlinkoOutcome(params: {
  serverSeed: string;
  clientSeed: string;
  nonce: number;
  rows: RowCount;
  risk: RiskLevel;
  betAmount: number;
  decimals?: number;
}): PlinkoDropOutcome {
  const { serverSeed, clientSeed, nonce, rows, risk, betAmount, decimals = 2 } = params;
  const floats = generateStakeFloats(serverSeed, clientSeed, nonce, rows);

  const path: (0 | 1)[] = [];
  let bucketIndex = 0;
  for (let i = 0; i < rows; i++) {
    const step: 0 | 1 = Math.floor(floats[i] * 2) === 1 ? 1 : 0;
    path.push(step);
    bucketIndex += step;
  }

  const multipliers = getMultipliers(risk, rows);
  const multiplier = multipliers[bucketIndex];
  const payout = roundCurrency(betAmount * multiplier, decimals);
  const profit = roundCurrency(payout - betAmount, decimals);

  return {
    path,
    bucketIndex,
    multiplier,
    betAmount,
    payout,
    profit,
    rows,
    risk,
    nonce,
  };
}

/**
 * Stake Originals exact Provably Fair Mines generator:
 * Generates 24 uniform floats via HMAC-SHA256 and selects `mineCount` unique tile indices (0..24)
 * from the shrinking pool `[0..24]`, matching Stake's published Mines algorithm.
 */
export function generateStakeMinesPositions(params: {
  serverSeed: string;
  clientSeed: string;
  nonce: number;
  mineCount: number;
}): Set<number> {
  const { serverSeed, clientSeed, nonce, mineCount } = params;
  const clampedMines = Math.max(1, Math.min(24, Math.floor(mineCount)));
  const floats = generateStakeFloats(serverSeed, clientSeed, nonce, 24);

  const pool = Array.from({ length: 25 }, (_, i) => i);
  const mines = new Set<number>();

  for (let i = 0; i < clampedMines; i++) {
    const idx = Math.floor(floats[i] * pool.length);
    const chosen = pool.splice(idx, 1)[0];
    mines.add(chosen);
  }

  return mines;
}

/**
 * High-speed cryptographic random drop for massive instant batches.
 */
export function generateFastRandomOutcome(params: {
  rows: RowCount;
  risk: RiskLevel;
  betAmount: number;
  nonce: number;
  decimals?: number;
}): PlinkoDropOutcome {
  const { rows, risk, betAmount, nonce, decimals = 2 } = params;
  const randBuf = new Uint32Array(1);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(randBuf);
  } else {
    randBuf[0] = Math.floor(Math.random() * 0x100000000);
  }
  const bits = randBuf[0];

  const path: (0 | 1)[] = [];
  let bucketIndex = 0;
  for (let i = 0; i < rows; i++) {
    const step: 0 | 1 = ((bits >>> i) & 1) as 0 | 1;
    path.push(step);
    bucketIndex += step;
  }

  const multipliers = getMultipliers(risk, rows);
  const multiplier = multipliers[bucketIndex];
  const payout = roundCurrency(betAmount * multiplier, decimals);
  const profit = roundCurrency(payout - betAmount, decimals);

  return {
    path,
    bucketIndex,
    multiplier,
    betAmount,
    payout,
    profit,
    rows,
    risk,
    nonce,
  };
}
