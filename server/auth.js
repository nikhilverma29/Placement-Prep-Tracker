import crypto from 'node:crypto';

const PIN_PATTERN = /^\d{4}$/;
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function isValidPin(pin) {
  return typeof pin === 'string' && PIN_PATTERN.test(pin);
}

export function hashPin(pin) {
  if (!isValidPin(pin)) {
    throw new Error('PIN must be exactly 4 digits');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPin(pin, storedHash) {
  if (!isValidPin(pin) || typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return false;
  }
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(pin, salt, 32);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function getPinVersion(pinHash) {
  if (!pinHash) return 'none';
  return crypto.createHash('sha256').update(pinHash).digest('hex').slice(0, 12);
}

export function signMemberToken(member, secret) {
  const payload = {
    memberId: member.id,
    pinVersion: getPinVersion(member.pin_hash),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyMemberToken(token, member, secret) {
  if (!member?.pin_hash) return true;
  if (typeof token !== 'string' || !token.includes('.')) return false;

  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return false;

  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (payload.memberId !== member.id) return false;
    if (payload.pinVersion !== getPinVersion(member.pin_hash)) return false;
    if (typeof payload.exp !== 'number' || payload.exp < Date.now()) return false;
    return true;
  } catch {
    return false;
  }
}
