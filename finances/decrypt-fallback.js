/* Desxifrat de reserva per al fitxer del mòbil, per als navegadors que no ofereixen crypto.subtle
   (p. ex. alguns fitxers oberts des d'una app al mòbil). Implementa PBKDF2-HMAC-SHA256 i AES-256 en
   mode CTR tal com el fa servir GCM. No comprova l'etiqueta GCM: una contrasenya incorrecta dona
   dades sense sentit i el JSON.parse posterior falla, que és el que avisa l'usuari. */
'use strict';
window.FinDecrypt = (() => {
  /* ---------- SHA-256 ---------- */
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  const IV = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const W = new Uint32Array(64);

  // Processa un bloc de 64 bytes (16 paraules a W[0..15]) sobre l'estat H
  function compress(H) {
    for (let i = 16; i < 64; i++) {
      const a = W[i - 15], b = W[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }

  // Hash de msg continuant des de l'estat `start`, sabent que abans ja s'havien processat `prefix` bytes
  function hashFrom(start, msg, prefix) {
    const H = new Int32Array(start);
    const total = prefix + msg.length;
    const padLen = ((msg.length + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(padLen);
    buf.set(msg); buf[msg.length] = 0x80;
    const bits = total * 8;
    buf[padLen - 4] = bits >>> 24; buf[padLen - 3] = bits >>> 16; buf[padLen - 2] = bits >>> 8; buf[padLen - 1] = bits;
    buf[padLen - 5] = Math.floor(bits / 0x100000000);
    for (let o = 0; o < padLen; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = (buf[o + i * 4] << 24) | (buf[o + i * 4 + 1] << 16) | (buf[o + i * 4 + 2] << 8) | buf[o + i * 4 + 3];
      compress(H);
    }
    return H;
  }
  const toBytes = H => { const out = new Uint8Array(32); for (let i = 0; i < 8; i++) { out[i * 4] = H[i] >>> 24; out[i * 4 + 1] = H[i] >>> 16; out[i * 4 + 2] = H[i] >>> 8; out[i * 4 + 3] = H[i]; } return out; };

  /* ---------- PBKDF2-HMAC-SHA256 (clau de 32 bytes, un sol bloc) ---------- */
  function pbkdf2(password, salt, iterations) {
    let key = new TextEncoder().encode(password);
    if (key.length > 64) key = toBytes(hashFrom(IV, key, 0));
    const ipad = new Uint8Array(64).fill(0x36), opad = new Uint8Array(64).fill(0x5c);
    for (let i = 0; i < key.length; i++) { ipad[i] ^= key[i]; opad[i] ^= key[i]; }
    // Estats després de processar els blocs ipad i opad: cada iteració només costa dos blocs més
    const blockState = block => { const H = new Int32Array(IV); for (let i = 0; i < 16; i++) W[i] = (block[i * 4] << 24) | (block[i * 4 + 1] << 16) | (block[i * 4 + 2] << 8) | block[i * 4 + 3]; compress(H); return H; };
    const iState = blockState(ipad), oState = blockState(opad);
    const hmac = msg => toBytes(hashFrom(oState, toBytes(hashFrom(iState, msg, 64)), 64));
    const first = new Uint8Array(salt.length + 4); first.set(salt); first[salt.length + 3] = 1;
    let u = hmac(first);
    const out = u.slice();
    for (let n = 1; n < iterations; n++) { u = hmac(u); for (let i = 0; i < 32; i++) out[i] ^= u[i]; }
    return out;
  }

  /* ---------- AES-256 (només xifrar blocs, que és el que fa servir CTR) ---------- */
  const SBOX = new Uint8Array(256);
  (() => {
    let p = 1, q = 1;
    do {
      p = p ^ ((p << 1) & 0xff) ^ (p & 0x80 ? 0x1b : 0);
      q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 0xff; if (q & 0x80) q ^= 0x09;
      const x = q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4));
      SBOX[p] = (x ^ 0x63) & 0xff;
    } while (p !== 1);
    SBOX[0] = 0x63;
  })();
  const xt = b => ((b << 1) ^ (b & 0x80 ? 0x1b : 0)) & 0xff;

  function expandKey(key) {
    const w = new Uint8Array(240);
    w.set(key);
    let rcon = 1;
    for (let i = 32; i < 240; i += 4) {
      let t0 = w[i - 4], t1 = w[i - 3], t2 = w[i - 2], t3 = w[i - 1];
      if (i % 32 === 0) { const tmp = t0; t0 = SBOX[t1] ^ rcon; t1 = SBOX[t2]; t2 = SBOX[t3]; t3 = SBOX[tmp]; rcon = xt(rcon); }
      else if (i % 32 === 16) { t0 = SBOX[t0]; t1 = SBOX[t1]; t2 = SBOX[t2]; t3 = SBOX[t3]; }
      w[i] = w[i - 32] ^ t0; w[i + 1] = w[i - 31] ^ t1; w[i + 2] = w[i - 30] ^ t2; w[i + 3] = w[i - 29] ^ t3;
    }
    return w;
  }

  function encryptBlock(w, input, out) {
    const s = new Uint8Array(16);
    for (let i = 0; i < 16; i++) s[i] = input[i] ^ w[i];
    for (let r = 1; r <= 14; r++) {
      const t = new Uint8Array(16);
      for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) t[c * 4 + row] = SBOX[s[((c + row) % 4) * 4 + row]]; // SubBytes + ShiftRows
      if (r < 14) {
        for (let c = 0; c < 4; c++) { // MixColumns
          const a0 = t[c * 4], a1 = t[c * 4 + 1], a2 = t[c * 4 + 2], a3 = t[c * 4 + 3], x = a0 ^ a1 ^ a2 ^ a3;
          t[c * 4] ^= x ^ xt(a0 ^ a1); t[c * 4 + 1] ^= x ^ xt(a1 ^ a2); t[c * 4 + 2] ^= x ^ xt(a2 ^ a3); t[c * 4 + 3] ^= x ^ xt(a3 ^ a0);
        }
      }
      for (let i = 0; i < 16; i++) s[i] = t[i] ^ w[r * 16 + i];
    }
    out.set(s);
  }

  /* ---------- GCM sense comprovar l'etiqueta: CTR començant pel comptador 2 ---------- */
  function gcmDecrypt(key, iv, data) {
    const w = expandKey(key);
    const ct = data.subarray(0, data.length - 16); // els últims 16 bytes són l'etiqueta
    const out = new Uint8Array(ct.length), ctr = new Uint8Array(16), ks = new Uint8Array(16);
    ctr.set(iv);
    let n = 2;
    for (let o = 0; o < ct.length; o += 16, n++) {
      ctr[12] = n >>> 24; ctr[13] = n >>> 16; ctr[14] = n >>> 8; ctr[15] = n;
      encryptBlock(w, ctr, ks);
      for (let i = 0; i < 16 && o + i < ct.length; i++) out[o + i] = ct[o + i] ^ ks[i];
    }
    return out;
  }

  return { pbkdf2, gcmDecrypt, sha256: msg => toBytes(hashFrom(IV, msg, 0)) };
})();
