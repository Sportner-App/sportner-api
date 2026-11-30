// Ortak yardımcılar: test kullanıcılarının kimlikleri ve token üretimi.
//
// Test kullanıcıları (lt_0001 … lt_0500) yük testi veritabanına SQL ile
// açıldı; kimlikleri md5('sportner-lt-' || i)::uuid ile sabit. Giriş uç
// noktası IP başına 10 dakikada 20 istekle sınırlı olduğu için token'lar
// giriş yapılmadan, test ortamının kendi JWT anahtarıyla burada üretilir.
// Bu anahtar yalnızca yük testi ortamında geçerlidir; canlıda işe yaramaz.
import crypto from "k6/crypto";
import encoding from "k6/encoding";

export const BASE_URL = __ENV.LT_BASE_URL;
const SECRET = __ENV.LT_JWT_SECRET;
const ISSUER = __ENV.LT_JWT_ISSUER;
const AUDIENCE = __ENV.LT_JWT_AUDIENCE;

if (!BASE_URL || !SECRET || !ISSUER || !AUDIENCE) {
  throw new Error("LT_* ortam değişkenleri eksik; ./run.sh ile çalıştırın.");
}
if (BASE_URL.includes("api-production")) {
  throw new Error("Yük testi canlı API'ye çalıştırılamaz.");
}

export const USER_COUNT = 500;

// İstanbul merkezli koordinatlar (etkinlikler ve konum filtreli sorgular için).
export const ISTANBUL = { lat: 41.0082, lng: 28.9784 };

export function userId(index) {
  const hex = crypto.md5(`sportner-lt-${index}`, "hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function base64Url(value) {
  return encoding.b64encode(value, "rawurl");
}

const tokenCache = {};

export function tokenFor(index) {
  const cached = tokenCache[index];
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp - now > 300) return cached.token;

  const exp = now + 2 * 60 * 60;
  const header = base64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64Url(
    JSON.stringify({
      sub: userId(index),
      jti: `${index}-${now}-${Math.random().toString(36).slice(2)}`,
      iss: ISSUER,
      aud: AUDIENCE,
      nbf: now - 5,
      iat: now - 5,
      exp,
    }),
  );
  const signature = crypto.hmac("sha256", SECRET, `${header}.${payload}`, "base64rawurl");
  const token = `${header}.${payload}.${signature}`;
  tokenCache[index] = { token, exp };
  return token;
}

export function authHeaders(index, extra = {}) {
  return {
    headers: {
      Authorization: `Bearer ${tokenFor(index)}`,
      "Content-Type": "application/json",
      "Accept-Language": "tr",
      ...extra,
    },
  };
}

// 1..USER_COUNT arasında, index'in ring üzerindeki arkadaşlarından biri.
// Seed'de her kullanıcı sonraki 20 kullanıcıyla arkadaş yapıldı.
export function friendOf(index, offset) {
  return ((index - 1 + offset) % USER_COUNT) + 1;
}

export function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
