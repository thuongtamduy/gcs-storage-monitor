import fs from "node:fs/promises";
import crypto from "node:crypto";
import path from "node:path";
import os from "node:os";

const DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token";
const CLOUD_PLATFORM_SCOPE = "https://www.googleapis.com/auth/cloud-platform";
const REFRESH_SKEW_MS = 5 * 60 * 1000; // 5 minutes buffer
const ASSERTION_LIFETIME_SEC = 3600; // 1 hour

let cachedToken = null;
let inFlightTokenPromise = null;
let resolvedCredential = null;

function base64UrlEncode(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input, typeof input === "string" ? "utf8" : undefined);
  return buffer.toString("base64url");
}

function signJwtRs256(payload, privateKeyPem) {
  const header = { alg: "RS256", typ: "JWT" };
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signInput = `${encodedHeader}.${encodedPayload}`;

  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signInput);
  signer.end();

  const signature = signer.sign(privateKeyPem);
  const encodedSignature = base64UrlEncode(signature);

  return `${signInput}.${encodedSignature}`;
}

export async function resolveCredential() {
  if (resolvedCredential) {
    return resolvedCredential;
  }

  const envPathOrJson = process.env.GCS_CREDENTIALS || process.env.GOOGLE_APPLICATION_CREDENTIALS;
  
  if (envPathOrJson) {
    const trimmed = envPathOrJson.trim();
    if (trimmed.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmed);
        resolvedCredential = validateAndFormatCredential(parsed, "env_json");
        return resolvedCredential;
      } catch (err) {
        throw new Error(`Failed to parse Google credentials JSON from environment variable: ${err.message}`);
      }
    }

    try {
      const raw = await fs.readFile(trimmed, "utf8");
      const parsed = JSON.parse(raw);
      resolvedCredential = validateAndFormatCredential(parsed, trimmed);
      return resolvedCredential;
    } catch (err) {
      throw new Error(`Failed to read Google credentials from file "${trimmed}": ${err.message}`);
    }
  }

  // Fallback to gcloud ADC well-known path
  const home = os.homedir();
  const wellKnownAdc = path.join(home, ".config", "gcloud", "application_default_credentials.json");
  try {
    const raw = await fs.readFile(wellKnownAdc, "utf8");
    const parsed = JSON.parse(raw);
    resolvedCredential = validateAndFormatCredential(parsed, "gcloud_adc");
    return resolvedCredential;
  } catch {
    // No ADC file
  }

  throw new Error(
    "No Google Cloud credentials found. Set GCS_CREDENTIALS or GOOGLE_APPLICATION_CREDENTIALS in .env"
  );
}

function validateAndFormatCredential(parsed, source) {
  if (parsed.type === "service_account") {
    if (!parsed.client_email || !parsed.private_key) {
      throw new Error(`Service account credential at "${source}" is missing client_email or private_key.`);
    }
    return {
      type: "service_account",
      projectId: parsed.project_id || process.env.GCP_PROJECT_ID || null,
      clientEmail: parsed.client_email,
      privateKey: parsed.private_key,
      tokenUri: parsed.token_uri || DEFAULT_TOKEN_URI,
      source,
    };
  }

  if (parsed.type === "authorized_user") {
    if (!parsed.client_id || !parsed.client_secret || !parsed.refresh_token) {
      throw new Error(`Authorized user credential at "${source}" is missing required OAuth2 fields.`);
    }
    return {
      type: "authorized_user",
      projectId: parsed.quota_project_id || process.env.GCP_PROJECT_ID || null,
      clientId: parsed.client_id,
      clientSecret: parsed.client_secret,
      refreshToken: parsed.refresh_token,
      source,
    };
  }

  throw new Error(`Unsupported Google credential type: "${parsed.type}" at "${source}"`);
}

async function fetchFreshToken(cred, timeoutMs = 15000) {
  const now = Date.now();

  const body = new URLSearchParams();
  let tokenUri = DEFAULT_TOKEN_URI;

  if (cred.type === "authorized_user") {
    body.set("grant_type", "refresh_token");
    body.set("client_id", cred.clientId);
    body.set("client_secret", cred.clientSecret);
    body.set("refresh_token", cred.refreshToken);
  } else {
    tokenUri = cred.tokenUri || DEFAULT_TOKEN_URI;
    const iat = Math.floor(now / 1000);
    const assertion = signJwtRs256(
      {
        iss: cred.clientEmail,
        scope: CLOUD_PLATFORM_SCOPE,
        aud: tokenUri,
        iat,
        exp: iat + ASSERTION_LIFETIME_SEC,
      },
      cred.privateKey
    );
    body.set("grant_type", "urn:ietf:params:oauth:grant-type:jwt-bearer");
    body.set("assertion", assertion);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(tokenUri, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      signal: controller.signal,
    });

    const json = await res.json();
    if (!res.ok || !json.access_token) {
      const errorMsg = json.error_description || json.error || `HTTP ${res.status}`;
      throw new Error(`Google OAuth2 token endpoint rejected credential: ${errorMsg}`);
    }

    return {
      token: json.access_token,
      expiresAt: now + (json.expires_in || 3600) * 1000,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function getGoogleAccessToken(timeoutMs = 15000) {
  const cred = await resolveCredential();
  const now = Date.now();

  if (cachedToken && cachedToken.expiresAt - REFRESH_SKEW_MS > now) {
    return cachedToken.token;
  }

  if (inFlightTokenPromise) {
    return inFlightTokenPromise;
  }

  inFlightTokenPromise = fetchFreshToken(cred, timeoutMs)
    .then((fresh) => {
      cachedToken = fresh;
      return fresh.token;
    })
    .finally(() => {
      inFlightTokenPromise = null;
    });

  return inFlightTokenPromise;
}

export async function getCredentialInfo() {
  try {
    const cred = await resolveCredential();
    return {
      type: cred.type,
      projectId: cred.projectId,
      clientEmail: cred.clientEmail || null,
      source: cred.source,
    };
  } catch (err) {
    return {
      error: err.message,
    };
  }
}
