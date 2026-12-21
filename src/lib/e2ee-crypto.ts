"use client";

export interface DeviceE2eeIdentity {
  keyId: string;
  userId: string;
  publicKeyJwk: JsonWebKey;
  privateKeyJwk: JsonWebKey;
  fingerprint: string;
  deviceLabel: string;
  createdAt: string;
}

export interface RemotePublicKeyRecord {
  key_id: string;
  user_id: string;
  device_label: string;
  public_key_jwk: string;
  fingerprint: string;
}

export interface WrappedDeviceKeyEnvelope {
  wrappedKey: string;
  wrapIv: string;
  epkJwk: JsonWebKey;
  userId: string;
}

const STORAGE_PREFIX = "ss_e2ee_device_key_v1_";

function toBase64(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (let i = 0; i < arr.length; i += 1) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function computeFingerprint(pubJwk: JsonWebKey): Promise<string> {
  const canonical = JSON.stringify({
    crv: pubJwk.crv,
    kty: pubJwk.kty,
    x: pubJwk.x,
    y: pubJwk.y,
  });
  const digest = await window.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(canonical)
  );
  return Array.from(new Uint8Array(digest))
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join(":");
}

export async function ensureDeviceE2eeIdentity(
  userId: string
): Promise<DeviceE2eeIdentity | null> {
  if (typeof window === "undefined" || !window.crypto?.subtle || !userId) {
    return null;
  }

  const storageKey = `${STORAGE_PREFIX}${userId}`;
  const raw = window.localStorage.getItem(storageKey);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as DeviceE2eeIdentity;
      if (parsed.keyId && parsed.publicKeyJwk && parsed.privateKeyJwk) {
        return parsed;
      }
    } catch {
      // Regenerate below if corrupted
    }
  }

  const keyPair = await window.crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveKey"]
  );
  const publicKeyJwk = await window.crypto.subtle.exportKey("jwk", keyPair.publicKey);
  const privateKeyJwk = await window.crypto.subtle.exportKey("jwk", keyPair.privateKey);
  const fingerprint = await computeFingerprint(publicKeyJwk);
  const keyId = `KEY-${fingerprint.replace(/:/g, "").slice(0, 12)}`;
  const deviceLabel =
    typeof navigator !== "undefined"
      ? `${navigator.platform || "Browser"} (${navigator.userAgent.includes("Chrome") ? "Chrome" : "Web"})`
      : "Browser Device";

  const identity: DeviceE2eeIdentity = {
    keyId,
    userId,
    publicKeyJwk,
    privateKeyJwk,
    fingerprint,
    deviceLabel,
    createdAt: new Date().toISOString(),
  };

  window.localStorage.setItem(storageKey, JSON.stringify(identity));
  return identity;
}

async function deriveAesWrapKey(
  ecdhPrivateKey: CryptoKey,
  ecdhPublicKey: CryptoKey
): Promise<CryptoKey> {
  return window.crypto.subtle.deriveKey(
    { name: "ECDH", public: ecdhPublicKey },
    ecdhPrivateKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptPrivateDirectMessage(params: {
  subject: string;
  body: string;
  targetKeys: RemotePublicKeyRecord[];
}): Promise<{
  ciphertext: string;
  iv: string;
  encryptedKeysJson: string;
}> {
  const cek = await window.crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );
  const rawCek = await window.crypto.subtle.exportKey("raw", cek);
  const iv = window.crypto.getRandomValues(new Uint8Array(12));

  const plaintext = new TextEncoder().encode(
    JSON.stringify({
      v: 1,
      subject: params.subject,
      body: params.body,
    })
  );

  const encryptedPayload = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
    cek,
    plaintext
  );

  const envelopes: Record<string, WrappedDeviceKeyEnvelope> = {};

  for (const target of params.targetKeys) {
    const recipientPubJwk = JSON.parse(target.public_key_jwk) as JsonWebKey;
    const recipientPubKey = await window.crypto.subtle.importKey(
      "jwk",
      recipientPubJwk,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      []
    );
    const ephemeral = await window.crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      true,
      ["deriveKey"]
    );
    const wrapKey = await deriveAesWrapKey(ephemeral.privateKey, recipientPubKey);
    const wrapIv = window.crypto.getRandomValues(new Uint8Array(12));
    const wrappedCek = await window.crypto.subtle.encrypt(
      { name: "AES-GCM", iv: wrapIv.buffer as ArrayBuffer },
      wrapKey,
      rawCek
    );
    const epkJwk = await window.crypto.subtle.exportKey("jwk", ephemeral.publicKey);
    envelopes[target.key_id] = {
      wrappedKey: toBase64(wrappedCek),
      wrapIv: toBase64(wrapIv),
      epkJwk,
      userId: target.user_id,
    };
  }

  return {
    ciphertext: toBase64(encryptedPayload),
    iv: toBase64(iv),
    encryptedKeysJson: JSON.stringify(envelopes),
  };
}

export async function decryptPrivateDirectMessage(params: {
  identity: DeviceE2eeIdentity;
  ciphertext: string;
  iv: string;
  encryptedKeysJson: string;
}): Promise<{ ok: true; subject: string; body: string } | { ok: false; error: string }> {
  try {
    const envelopes = JSON.parse(params.encryptedKeysJson) as Record<
      string,
      WrappedDeviceKeyEnvelope
    >;
    const envelope = envelopes[params.identity.keyId];
    if (!envelope) {
      return {
        ok: false,
        error: "Encrypted for another device key. Open this message from your enrolled browser.",
      };
    }

    const ownPrivKey = await window.crypto.subtle.importKey(
      "jwk",
      params.identity.privateKeyJwk,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      ["deriveKey"]
    );
    const senderEpk = await window.crypto.subtle.importKey(
      "jwk",
      envelope.epkJwk,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      []
    );
    const wrapKey = await deriveAesWrapKey(ownPrivKey, senderEpk);
    const wrapIvBytes = fromBase64(envelope.wrapIv);
    const wrappedKeyBytes = fromBase64(envelope.wrappedKey);
    const rawCek = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: wrapIvBytes.buffer as ArrayBuffer },
      wrapKey,
      wrappedKeyBytes.buffer as ArrayBuffer
    );
    const cek = await window.crypto.subtle.importKey(
      "raw",
      rawCek,
      { name: "AES-GCM" },
      false,
      ["decrypt"]
    );
    const ivBytes = fromBase64(params.iv);
    const cipherBytes = fromBase64(params.ciphertext);
    const decrypted = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: ivBytes.buffer as ArrayBuffer },
      cek,
      cipherBytes.buffer as ArrayBuffer
    );

    const decoded = JSON.parse(new TextDecoder().decode(decrypted)) as {
      subject?: string;
      body?: string;
    };
    return {
      ok: true,
      subject: decoded.subject ?? "(No Subject)",
      body: decoded.body ?? "",
    };
  } catch {
    return {
      ok: false,
      error: "Unable to decrypt message with this device key.",
    };
  }
}
