// Encrypted durable backups for the cloud runner. No environment loading or network.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';

function keyBytes(key) {
  const bytes = Buffer.from(key ?? '', 'base64');
  if (bytes.length !== 32) throw new Error('ASTO_STATE_KEY must encode 32 bytes');
  return bytes;
}
export function encryptState(value, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyBytes(key), iv);
  const body = Buffer.concat([cipher.update(gzipSync(Buffer.from(JSON.stringify(value)))), cipher.final()]);
  return Buffer.concat([Buffer.from('ASTO1'), iv, cipher.getAuthTag(), body]);
}
export function decryptState(bytes, key) {
  if (bytes.subarray(0,5).toString() !== 'ASTO1') throw new Error('invalid encrypted state format');
  const decipher = createDecipheriv('aes-256-gcm', keyBytes(key), bytes.subarray(5,17));
  decipher.setAuthTag(bytes.subarray(17,33));
  const plain = gunzipSync(Buffer.concat([decipher.update(bytes.subarray(33)), decipher.final()]));
  return JSON.parse(plain.toString('utf8'));
}
export function claimSlot(ledger, date, slot, owner) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || ![1,2].includes(slot)) throw new Error('invalid daily slot');
  const slug = `morning-${date}-${slot}`;
  if (ledger.slots[slug]) return null;
  ledger.slots[slug] = { state: 'claimed', owner, claimedAt: new Date().toISOString() };
  return slug;
}
