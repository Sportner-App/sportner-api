// Yük testi senaryoları.
//
//   browse: uygulamayı açıp gezen kullanıcı. Ana sayfa etkinlikleri, keşfet
//           gönderileri, sohbet listesi, bildirimler, etkinlik detayı; arada
//           beğeni, etkinliğe başvuru ve gönderi paylaşımı.
//   chat:   sohbet listesi açık bekleyen kullanıcı. SignalR'a bağlı kalır,
//           ~10 saniyede bir mesaj atar ve mesajın "ConversationUpdated"
//           olarak kendisine geri dönme süresini ölçer.
//
// Tepe yük PEAK ile ayarlanır (eşzamanlı browse kullanıcısı); chat bunun
// beşte biri kadardır. Örnek: ./run.sh load.js -e PEAK=100
import http from "k6/http";
import exec from "k6/execution";
import { check, group, sleep } from "k6";
import { Counter, Rate, Trend } from "k6/metrics";
import { WebSocket } from "k6/websockets";
import {
  BASE_URL,
  ISTANBUL,
  USER_COUNT,
  authHeaders,
  friendOf,
  randomInt,
  tokenFor,
  userId,
} from "./lib.js";

const PEAK = Number(__ENV.PEAK || 50);
const HOLD = __ENV.HOLD || "3m";
const CHAT_PEAK = Math.max(1, Math.round(PEAK / 5));

const rateLimited = new Counter("rate_limited");
const appErrors = new Rate("app_errors");
const chatDelivery = new Trend("chat_delivery_ms", true);
const chatMissed = new Counter("chat_missed");
const hubConnectFailed = new Counter("hub_connect_failed");

function ramp(peak) {
  return [
    { duration: "1m", target: Math.round(peak * 0.2) },
    { duration: "1m", target: Math.round(peak * 0.5) },
    { duration: "1m", target: peak },
    { duration: HOLD, target: peak },
    { duration: "30s", target: 0 },
  ];
}

export const options = {
  scenarios: {
    browse: { executor: "ramping-vus", exec: "browse", startVUs: 1, stages: ramp(PEAK) },
    chat: { executor: "ramping-vus", exec: "chat", startVUs: 1, stages: ramp(CHAT_PEAK) },
  },
  thresholds: {
    "http_req_duration{kind:read}": ["p(95)<800"],
    "http_req_duration{kind:write}": ["p(95)<1500"],
    app_errors: ["rate<0.01"],
    chat_delivery_ms: ["p(95)<2000"],
  },
  summaryTrendStats: ["avg", "med", "p(90)", "p(95)", "p(99)", "max"],
};

function track(res, name) {
  if (res.status === 429) rateLimited.add(1, { name });
  const failed = res.status >= 400 && res.status !== 429 && !(res.status === 409 && name === "post_like");
  appErrors.add(failed ? 1 : 0, { name });
  if (failed) console.warn(`${name} ${res.status} ${String(res.body).slice(0, 160)}`);
  return res;
}

function get(path, user, name) {
  return track(
    http.get(`${BASE_URL}${path}`, { ...authHeaders(user), tags: { name, kind: "read" } }),
    name,
  );
}

function post(path, body, user, name) {
  return track(
    http.post(`${BASE_URL}${path}`, body === null ? null : JSON.stringify(body), {
      ...authHeaders(user),
      tags: { name, kind: "write" },
    }),
    name,
  );
}

function think(min = 1, max = 3) {
  sleep(min + Math.random() * (max - min));
}

export function browse() {
  const user = randomInt(1, 400);
  const lat = (ISTANBUL.lat + (Math.random() - 0.5) * 0.1).toFixed(4);
  const lng = (ISTANBUL.lng + (Math.random() - 0.5) * 0.1).toFixed(4);

  let events = [];
  group("açılış", () => {
    const home = get(`/api/events?lat=${lat}&lng=${lng}&radiusKm=50&page=1&pageSize=20`, user, "events_list");
    if (home.status === 200) events = home.json("items") || [];
    get("/api/conversations/unread-status", user, "conversations_unread");
    get("/api/notifications?page=1&pageSize=20", user, "notifications");
  });
  think();

  if (events.length > 0 && Math.random() < 0.7) {
    const event = events[randomInt(0, events.length - 1)];
    group("etkinlik detayı", () => {
      get(`/api/events/${event.id}`, user, "event_detail");
      if (Math.random() < 0.08) post(`/api/events/${event.id}/apply`, null, user, "event_apply");
    });
    think();
  }

  if (Math.random() < 0.4) {
    get(`/api/events?lat=${lat}&lng=${lng}&radiusKm=50&page=2&pageSize=20`, user, "events_list_page2");
    think(0.5, 1.5);
  }

  let posts = [];
  group("keşfet", () => {
    const explore = get("/api/explore/posts?limit=12", user, "explore_posts");
    if (explore.status === 200) posts = explore.json() || [];
    if (posts.length > 0 && Math.random() < 0.5) {
      const last = posts[posts.length - 1];
      get(`/api/explore/posts?limit=12&before=${encodeURIComponent(last.id)}`, user, "explore_posts_more");
    }
    if (posts.length > 0 && Math.random() < 0.15) {
      post(`/api/posts/${posts[0].id}/likes`, null, user, "post_like");
    }
  });
  think();

  group("sohbetler", () => {
    get("/api/conversations?page=1&pageSize=20", user, "conversations_list");
  });

  if (Math.random() < 0.03) {
    track(
      http.post(
        `${BASE_URL}/api/posts`,
        { content: `Yük testi gönderisi ${user}-${Date.now()}` },
        {
          headers: { Authorization: `Bearer ${tokenFor(user)}` },
          tags: { name: "post_create", kind: "write" },
        },
      ),
      "post_create",
    );
  }

  get(`/api/users/${userId(friendOf(user, randomInt(1, 20)))}/posts?limit=12`, user, "user_posts");
  think(2, 5);
}

const RECORD_SEPARATOR = "\u001e";

export function chat() {
  // Chat kullanıcıları browse'dan ayrık dilimden seçilir (401-500): aynı
  // kullanıcının iki senaryoda dakikalık istek sınırına takılmasın.
  const user = 401 + (exec.vu.idInTest % 100);
  const friend = friendOf(user, randomInt(1, 20));

  const direct = post("/api/conversations/direct", { otherUserId: userId(friend) }, user, "dm_open");
  if (direct.status >= 300) {
    sleep(5);
    return;
  }
  const conversationId = direct.json("id") || direct.json("conversationId");

  const negotiate = http.post(`${BASE_URL}/hubs/event-chat/negotiate?negotiateVersion=1`, null, {
    headers: { Authorization: `Bearer ${tokenFor(user)}` },
    tags: { name: "hub_negotiate", kind: "read" },
  });
  if (negotiate.status !== 200) {
    hubConnectFailed.add(1);
    track(negotiate, "hub_negotiate");
    sleep(5);
    return;
  }
  const connectionToken = negotiate.json("connectionToken");
  const wsBase = BASE_URL.replace(/^http/, "ws");
  const socket = new WebSocket(
    `${wsBase}/hubs/event-chat?id=${encodeURIComponent(connectionToken)}&access_token=${encodeURIComponent(tokenFor(user))}`,
  );

  const pending = [];
  let ready = false;
  let pingTimer;
  let sendTimer;

  socket.onopen = () => {
    socket.send(JSON.stringify({ protocol: "json", version: 1 }) + RECORD_SEPARATOR);
  };

  socket.onmessage = (event) => {
    for (const frame of String(event.data).split(RECORD_SEPARATOR)) {
      if (!frame) continue;
      const message = JSON.parse(frame);
      if (!ready && Object.keys(message).length === 0) {
        ready = true;
        continue;
      }
      if (message.type === 1 && message.target === "ConversationUpdated") {
        const payload = message.arguments && message.arguments[0];
        const id = payload && (payload.conversationId || payload.ConversationId);
        if (id === conversationId && pending.length > 0) {
          chatDelivery.add(Date.now() - pending.shift());
        }
      }
      if (message.type === 7) socket.close();
    }
  };

  socket.onerror = () => hubConnectFailed.add(1);

  pingTimer = setInterval(() => {
    if (ready) socket.send(JSON.stringify({ type: 6 }) + RECORD_SEPARATOR);
  }, 15000);

  sendTimer = setInterval(() => {
    if (!ready) return;
    // Aynı anda birden fazla mesaj yanıtsız kaldıysa eşleme bozulur; eskisini kayıp say.
    while (pending.length > 2) {
      pending.shift();
      chatMissed.add(1);
    }
    pending.push(Date.now());
    post(
      `/api/conversations/${conversationId}/messages`,
      { content: `Yük testi mesajı ${Date.now()}` },
      user,
      "message_send",
    );
  }, 8000 + randomInt(0, 4000));

  setTimeout(() => {
    clearInterval(pingTimer);
    clearInterval(sendTimer);
    chatMissed.add(pending.length);
    socket.close();
  }, 60000);

  socket.onclose = () => {
    clearInterval(pingTimer);
    clearInterval(sendTimer);
  };

  check(direct, { "dm opened": (r) => r.status < 300 });
}
