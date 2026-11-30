// Örnek veri: her test kullanıcısı gerçek API üzerinden
// 1 etkinlik açar (yayınlar), 2 gönderi paylaşır, bir arkadaşıyla DM başlatıp
// 3 mesaj atar ve bir arkadaşının etkinliğine katılmak için başvurur.
// Bir kez çalıştırılır: ./run.sh seed.js
import http from "k6/http";
import exec from "k6/execution";
import { check } from "k6";
import { Counter } from "k6/metrics";
import {
  BASE_URL,
  ISTANBUL,
  USER_COUNT,
  authHeaders,
  friendOf,
  randomInt,
  userId,
} from "./lib.js";

const failures = new Counter("seed_failures");

export const options = {
  scenarios: {
    seed: {
      executor: "shared-iterations",
      vus: 20,
      iterations: USER_COUNT,
      maxDuration: "20m",
    },
  },
};

export function setup() {
  const res = http.get(`${BASE_URL}/api/sports`, authHeaders(1));
  const sports = (res.json("items") || []).slice(0, 6).map((sport) => sport.id);
  if (sports.length === 0) throw new Error("Spor kataloğu boş");
  return { sports };
}

function ok(res, label) {
  const passed = check(res, { [label]: (r) => r.status >= 200 && r.status < 300 });
  if (!passed) {
    failures.add(1, { step: label });
    console.warn(`${label} ${res.status} ${String(res.body).slice(0, 200)}`);
  }
  return passed;
}

export default function ({ sports }) {
  const i = exec.scenario.iterationInTest + 1;
  const auth = authHeaders(i);

  // Etkinlik
  const date = new Date(Date.now() + randomInt(1, 14) * 86400000 + randomInt(8, 20) * 3600000);
  const created = http.post(
    `${BASE_URL}/api/events`,
    JSON.stringify({
      sportId: sports[i % sports.length],
      title: `Yük testi etkinliği ${i}`,
      description: "Otomatik oluşturulan test etkinliği",
      eventDate: date.toISOString(),
      durationMinutes: 90,
      latitude: +(ISTANBUL.lat + (Math.random() - 0.5) * 0.2).toFixed(6),
      longitude: +(ISTANBUL.lng + (Math.random() - 0.5) * 0.3).toFixed(6),
      address: `Test sahası ${i}, İstanbul`,
      maxParticipants: randomInt(6, 14),
      skillLevel: 1,
    }),
    auth,
  );
  if (ok(created, "event_create")) {
    const eventId = created.json("id");
    ok(http.post(`${BASE_URL}/api/events/${eventId}/publish`, null, auth), "event_publish");
  }

  // Gönderiler (multipart yerine form alanı; medya yok)
  for (let n = 1; n <= 2; n++) {
    ok(
      http.post(
        `${BASE_URL}/api/posts`,
        { content: `Test gönderisi ${i}-${n} #yuktesti` },
        { headers: { Authorization: auth.headers.Authorization } },
      ),
      "post_create",
    );
  }

  // DM
  const conversation = http.post(
    `${BASE_URL}/api/conversations/direct`,
    JSON.stringify({ otherUserId: userId(friendOf(i, 1)) }),
    auth,
  );
  if (ok(conversation, "dm_create")) {
    const conversationId = conversation.json("id") || conversation.json("conversationId");
    for (let n = 1; n <= 3; n++) {
      ok(
        http.post(
          `${BASE_URL}/api/conversations/${conversationId}/messages`,
          JSON.stringify({ content: `Merhaba, test mesajı ${n}` }),
          auth,
        ),
        "message_send",
      );
    }
  }
}

