// SHA-1 fed a piece at a time. The asset store names the bytes of every version by their SHA-1
// (hex); WebCrypto digests one whole buffer only, so bytes read a part at a time and never held
// whole (an upload in parts, doc-asset-upload.js) are hashed here, in order, as they are read.
//
//   const hasher = sha1Create();
//   hasher.update(bytes); ...           Uint8Array pieces, in order, of any length
//   hasher.hexGet()                     the hash of all of them (the hasher is done then)
//   hasher.sizeGet()                    how many bytes it took
export function sha1Create() {
  const state = new Int32Array([0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476, 0xc3d2e1f0 | 0]);
  const word = new Int32Array(80);
  const block = new Uint8Array(64);
  let blockLength = 0;
  let size = 0;
  let digest;

  const compress = (bytes, offset) => {
    for (let index = 0; index < 16; index++) {
      const at = offset + index * 4;
      word[index] = (bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3];
    }
    for (let index = 16; index < 80; index++) {
      const mixed = word[index - 3] ^ word[index - 8] ^ word[index - 14] ^ word[index - 16];
      word[index] = (mixed << 1) | (mixed >>> 31);
    }
    let a = state[0];
    let b = state[1];
    let c = state[2];
    let d = state[3];
    let e = state[4];
    for (let index = 0; index < 80; index++) {
      let mix;
      let constant;
      if (index < 20) { mix = (b & c) | (~b & d); constant = 0x5a827999; }
      else if (index < 40) { mix = b ^ c ^ d; constant = 0x6ed9eba1; }
      else if (index < 60) { mix = (b & c) | (b & d) | (c & d); constant = 0x8f1bbcdc | 0; }
      else { mix = b ^ c ^ d; constant = 0xca62c1d6 | 0; }
      const next = (((a << 5) | (a >>> 27)) + mix + e + constant + word[index]) | 0;
      e = d;
      d = c;
      c = (b << 30) | (b >>> 2);
      b = a;
      a = next;
    }
    state[0] = (state[0] + a) | 0;
    state[1] = (state[1] + b) | 0;
    state[2] = (state[2] + c) | 0;
    state[3] = (state[3] + d) | 0;
    state[4] = (state[4] + e) | 0;
  };

  const update = (bytes) => {
    if (digest) throw new Error('the hash is read already: a hasher takes no bytes after it');
    const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    size += input.length;
    let offset = 0;
    if (blockLength > 0) {
      const taken = Math.min(64 - blockLength, input.length);
      block.set(input.subarray(0, taken), blockLength);
      blockLength += taken;
      offset = taken;
      if (blockLength < 64) return;
      compress(block, 0);
      blockLength = 0;
    }
    for (; offset + 64 <= input.length; offset += 64) compress(input, offset);
    if (offset < input.length) {
      block.set(input.subarray(offset), 0);
      blockLength = input.length - offset;
    }
  };

  const digestGet = () => {
    if (digest) return digest;
    // the padding: 0x80, zeros, then the length in bits, 64 bits big-endian
    const bitHigh = Math.floor(size / 0x20000000);
    const bitLow = (size % 0x20000000) * 8;
    block[blockLength++] = 0x80;
    if (blockLength > 56) {
      block.fill(0, blockLength);
      compress(block, 0);
      blockLength = 0;
    }
    block.fill(0, blockLength, 56);
    for (let index = 0; index < 4; index++) {
      block[56 + index] = (bitHigh >>> (24 - index * 8)) & 0xff;
      block[60 + index] = (bitLow >>> (24 - index * 8)) & 0xff;
    }
    compress(block, 0);
    digest = new Uint8Array(20);
    for (let index = 0; index < 5; index++) {
      digest[index * 4] = (state[index] >>> 24) & 0xff;
      digest[index * 4 + 1] = (state[index] >>> 16) & 0xff;
      digest[index * 4 + 2] = (state[index] >>> 8) & 0xff;
      digest[index * 4 + 3] = state[index] & 0xff;
    }
    return digest;
  };

  return {
    update,
    sizeGet: () => size,
    digestGet,
    hexGet: () => [...digestGet()].map((one) => one.toString(16).padStart(2, '0')).join(''),
  };
}
