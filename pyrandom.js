/* Générateur compatible Python (Mersenne Twister MT19937) : mêmes tirages que random.Random(seed) de Python 3.
   Sert à reproduire EXACTEMENT les répartitions du moteur Python pour les tests différentiels. */
(function (root) {
  "use strict";
  class PyRandom {
    constructor(seed) { this.mt = new Uint32Array(624); this.mti = 625; this.seed(seed); }
    _initGenrand(s) {
      const mt = this.mt;
      mt[0] = s >>> 0;
      for (let i = 1; i < 624; i++) {
        const prev = mt[i - 1] ^ (mt[i - 1] >>> 30);
        mt[i] = (Math.imul(1812433253, prev) + i) >>> 0;
      }
      this.mti = 624;
    }
    _initByArray(key) {
      this._initGenrand(19650218);
      const mt = this.mt;
      let i = 1, j = 0;
      const n = key.length;
      for (let k = Math.max(624, n); k > 0; k--) {
        const prev = mt[i - 1] ^ (mt[i - 1] >>> 30);
        mt[i] = ((mt[i] ^ Math.imul(prev, 1664525)) + key[j] + j) >>> 0;
        i++; j++;
        if (i >= 624) { mt[0] = mt[623]; i = 1; }
        if (j >= n) j = 0;
      }
      for (let k = 623; k > 0; k--) {
        const prev = mt[i - 1] ^ (mt[i - 1] >>> 30);
        mt[i] = ((mt[i] ^ Math.imul(prev, 1566083941)) - i) >>> 0;
        i++;
        if (i >= 624) { mt[0] = mt[623]; i = 1; }
      }
      mt[0] = 0x80000000;
      this.mti = 624;
    }
    seed(a) {
      let key;
      if (a === null || a === undefined) {
        key = new Uint32Array(8);
        (root.crypto || globalThis.crypto).getRandomValues(key);
        key = Array.from(key);
      } else {
        let n = BigInt(Math.trunc(Number(a)));
        if (n < 0n) n = -n;
        key = [];
        if (n === 0n) key.push(0);
        while (n > 0n) { key.push(Number(n & 0xffffffffn)); n >>= 32n; }
      }
      this._initByArray(key);
    }
    _u32() {
      const mt = this.mt;
      if (this.mti >= 624) {
        let kk = 0, y;
        for (; kk < 624 - 397; kk++) {
          y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff);
          mt[kk] = mt[kk + 397] ^ (y >>> 1) ^ ((y & 1) ? 0x9908b0df : 0);
        }
        for (; kk < 623; kk++) {
          y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff);
          mt[kk] = mt[kk + (397 - 624)] ^ (y >>> 1) ^ ((y & 1) ? 0x9908b0df : 0);
        }
        y = (mt[623] & 0x80000000) | (mt[0] & 0x7fffffff);
        mt[623] = mt[396] ^ (y >>> 1) ^ ((y & 1) ? 0x9908b0df : 0);
        this.mti = 0;
      }
      let y = mt[this.mti++];
      y ^= y >>> 11;
      y ^= (y << 7) & 0x9d2c5680;
      y ^= (y << 15) & 0xefc60000;
      y ^= y >>> 18;
      return y >>> 0;
    }
    random() {
      const a = this._u32() >>> 5, b = this._u32() >>> 6;
      return (a * 67108864.0 + b) * (1.0 / 9007199254740992.0);
    }
    getrandbits(k) { return k === 0 ? 0 : this._u32() >>> (32 - k); }
    randbelow(n) {
      if (n <= 0) return 0;
      const k = 32 - Math.clz32(n);
      let r = this.getrandbits(k);
      while (r >= n) r = this.getrandbits(k);
      return r;
    }
    shuffle(x) {
      for (let i = x.length - 1; i >= 1; i--) {
        const j = this.randbelow(i + 1);
        const t = x[i]; x[i] = x[j]; x[j] = t;
      }
    }
    sample(population, k) {
      const n = population.length;
      if (!(k >= 0 && k <= n)) throw new Error("Sample larger than population or is negative");
      const result = new Array(k);
      let setsize = 21;
      if (k > 5) setsize += Math.pow(4, Math.ceil(Math.log(k * 3) / Math.log(4)));
      if (n <= setsize) {
        const pool = population.slice();
        for (let i = 0; i < k; i++) {
          const j = this.randbelow(n - i);
          result[i] = pool[j];
          pool[j] = pool[n - i - 1];
        }
      } else {
        const selected = new Set();
        for (let i = 0; i < k; i++) {
          let j = this.randbelow(n);
          while (selected.has(j)) j = this.randbelow(n);
          selected.add(j);
          result[i] = population[j];
        }
      }
      return result;
    }
  }
  root.PyRandom = PyRandom;
  if (typeof module !== "undefined" && module.exports) module.exports = PyRandom;
})(typeof self !== "undefined" ? self : globalThis);
