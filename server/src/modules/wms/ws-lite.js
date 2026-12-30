/**
 * The little of the WebSocket protocol (RFC 6455) the agent link needs, so that
 * neither side needs a package. The same file sits in server/src/modules/wms/ws-lite.js.
 */
import { createHash, randomBytes } from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
export const OP = { TEXT: 1, CLOSE: 8, PING: 9, PONG: 10 };
export const acceptKey = (key) => createHash('sha1').update(key + GUID).digest('base64');

/** One whole message as one frame. A client must mask what it sends; a server must not. */
export function frame(opcode, payload = Buffer.alloc(0), mask = false) {
  const data = Buffer.from(payload);
  const size = data.length;
  const extra = size < 126 ? 0 : size < 65536 ? 2 : 8;
  const head = Buffer.alloc(2 + extra);
  head[0] = 0x80 | opcode;
  head[1] = (mask ? 0x80 : 0) | (extra === 0 ? size : extra === 2 ? 126 : 127);
  if (extra === 2) head.writeUInt16BE(size, 2);
  if (extra === 8) head.writeBigUInt64BE(BigInt(size), 2);
  if (!mask) return Buffer.concat([head, data]);
  const key = randomBytes(4);
  for (let i = 0; i < data.length; i += 1) data[i] ^= key[i & 3];
  return Buffer.concat([head, key, data]);
}

/** Feed it socket chunks; it calls back once per complete message. Returns false on rubbish or an oversize message. */
export function reader(onMessage, maxBytes = 20 * 1024 * 1024) {
  let buf = Buffer.alloc(0);
  let parts = [];
  let kind = 0;
  let total = 0;
  return (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length < 2) return true;
      const fin = buf[0] & 0x80;
      const opcode = buf[0] & 0x0f;
      const masked = buf[1] & 0x80;
      let size = buf[1] & 0x7f;
      let at = 2;
      if (size === 126) { if (buf.length < 4) return true; size = buf.readUInt16BE(2); at = 4; }
      else if (size === 127) { if (buf.length < 10) return true; size = Number(buf.readBigUInt64BE(2)); at = 10; }
      if (size > maxBytes || total + size > maxBytes) return false;
      const need = at + (masked ? 4 : 0) + size;
      if (buf.length < need) return true;
      const key = masked ? buf.subarray(at, at + 4) : null;
      const data = Buffer.from(buf.subarray(masked ? at + 4 : at, need));
      if (key) for (let i = 0; i < data.length; i += 1) data[i] ^= key[i & 3];
      buf = buf.subarray(need);
      if (opcode >= 8) { onMessage(opcode, data); continue; }
      if (opcode) kind = opcode;
      parts.push(data);
      total += data.length;
      if (fin) {
        const whole = Buffer.concat(parts);
        parts = []; total = 0;
        onMessage(kind, whole);
      }
    }
  };
}
