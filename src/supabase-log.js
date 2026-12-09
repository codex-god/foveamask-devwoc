const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const aad = encoder.encode('FoveaMask reading log v2');
const encode = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function decode(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value) || value.length % 4 === 1) throw new Error('Invalid encoding');
  const bytes = Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  if (encode(bytes) !== value) throw new Error('Invalid encoding');
  return bytes;
}
async function relay(path, body) {
  const service = globalThis.Relay;
  if (!service?.call) throw new Error('The Supabase connection is unavailable here.');
  const response = await service.call('supabase', body, { path, timeout: 10000 });
  if (!response.ok) throw new Error(`Supabase did not complete the request. ${service.message(response)}`);
  return response.data;
}
async function material(bytes) {
  const key = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const lookup = encode(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
  return { key, lookup };
}
function requireCrypto() {
  if (!globalThis.crypto?.subtle) throw new Error('Encrypted backup needs a secure browser connection.');
}
export async function backUpRows(rows) {
  requireCrypto();
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const { key, lookup } = await material(bytes);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, encoder.encode(JSON.stringify(rows)));
  const payload = `${encode(iv)}.${encode(new Uint8Array(sealed))}`;
  const result = await relay('rpc/save_reading_log', { backup_id: lookup, encrypted_log: payload });
  if (result !== true) throw new Error('Supabase did not confirm the backup.');
  return `FM2.${encode(bytes)}`;
}
export async function fetchRows(code) {
  if (!/^FM2\.[A-Za-z0-9_-]{43}$/.test(code)) throw new Error('We couldn’t read that encrypted recovery code.');
  let bytes;
  try { bytes = decode(code.slice(4)); } catch { throw new Error('We couldn’t read that encrypted recovery code.'); }
  requireCrypto();
  const { key, lookup } = await material(bytes);
  const payload = await relay('rpc/restore_reading_log', { backup_id: lookup });
  if (payload === null) throw new Error('Supabase did not find a backup for that code.');
  try {
    if (typeof payload !== 'string' || payload.length > 2500) throw new Error();
    const parts = payload.split('.');
    if (parts.length !== 2) throw new Error();
    const iv = decode(parts[0]);
    if (iv.length !== 12) throw new Error();
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, decode(parts[1]));
    return JSON.parse(decoder.decode(plaintext));
  } catch { throw new Error('We couldn’t decrypt the backup. Your browser’s log has not changed.'); }
}
