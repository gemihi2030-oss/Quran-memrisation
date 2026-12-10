// عامل الخدمة: يجعل التطبيق يعمل كتطبيق حقيقي دون إنترنت
// «من الجهاز أولاً»: يُفتح التطبيق دائماً فوراً من ملفاته المحفوظة في الهاتف (حتى مع شبكة ضعيفة لا تجيب)،
// والنسخة الجديدة تُنزَّل في الخلفية عند توفر الإنترنت ثم تُطبَّق عند العودة إلى التطبيق.
const CACHE = "quran-mem-v2.18.0"; // ملفات هذه النسخة (تُحذف القديمة بعد التحديث)
const RUNTIME = "quran-mem-runtime"; // الخطوط: تبقى بين النسخ
const FONTS_CSS = "https://fonts.googleapis.com/css2?family=Amiri+Quran&family=Tajawal:wght@400;500;700;800&display=swap";
const ASSETS = [
  "./", "index.html", "css/style.css", "manifest.webmanifest",
  "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png",
  "js/main.js", "js/util.js", "js/db.js", "js/srs.js", "js/state.js", "js/router.js",
  "js/quran.js", "js/quran-meta.js", "js/media.js",
  "js/views/home.js", "js/views/review.js", "js/views/mushaf.js", "js/views/editor.js",
  "js/views/detail.js", "js/views/range.js", "js/views/settings.js", "js/views/cards.js",
  "js/views/lightbox.js", "js/views/notes.js", "js/views/maps.js",
  "js/habits.js", "js/views/habits.js", "js/views/duas.js",
];

// طلب شبكة بمهلة: الشبكة الضعيفة قد لا تجيب أبداً
function fetchWithin(req, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    fetch(req).then(
      res => {
        clearTimeout(timer);
        resolve(res);
      },
      err => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

// الخطوط (ومنها خط المصحف) تُحفظ مرة واحدة لتعمل دون إنترنت — محاولة لا تمنع التثبيت إن فشلت
async function precacheFonts() {
  try {
    const rt = await caches.open(RUNTIME);
    if (await rt.match(FONTS_CSS)) return;
    const res = await fetchWithin(FONTS_CSS, 15000);
    if (!res.ok) return;
    const css = await res.clone().text();
    await rt.put(FONTS_CSS, res);
    const urls = [...css.matchAll(/url\((https:[^)]+)\)/g)].map(m => m[1]);
    await Promise.all(urls.map(u => fetchWithin(u, 20000).then(r => (r.ok ? rt.put(u, r) : null)).catch(() => null)));
  } catch {}
}

self.addEventListener("install", e => {
  // cache: "reload" يتجاوز ذاكرة المتصفح المؤقتة، حتى لا تُخزَّن ملفات من نسخة قديمة مع ملفات النسخة الجديدة
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: "reload" }))))
      .then(() => precacheFonts())
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== RUNTIME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // نصوص الآيات لا تمر من هنا: يحفظها التطبيق نفسه في قاعدة بياناته
  if (url.hostname === "api.alquran.cloud") return;

  if (url.origin === location.origin) {
    e.respondWith(appFile(req));
    return;
  }
  if (url.hostname.endsWith("googleapis.com") || url.hostname.endsWith("gstatic.com")) {
    e.respondWith(fontFile(req));
  }
});

// ملفات التطبيق: من هذه النسخة المحفوظة فوراً، والشبكة فقط لما ليس محفوظاً
async function appFile(req) {
  const cache = await caches.open(CACHE);
  // فتح التطبيق (أي رابط داخله، مع # أو بدونه) ← الصفحة الرئيسية المحفوظة
  if (req.mode === "navigate") {
    const shell = (await cache.match("./")) || (await cache.match("index.html"));
    if (shell) return shell;
  } else if (req.cache !== "reload") {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
  }
  // غير محفوظ (أو طلب إصلاح صريح): من الشبكة بمهلة، مع الرجوع إلى المحفوظ
  try {
    const res = await fetchWithin(new Request(req, { cache: "no-cache" }), 8000);
    if (res.ok && req.mode !== "navigate") cache.put(req, res.clone());
    return res;
  } catch {
    const hit = (await cache.match(req, { ignoreSearch: true })) || (req.mode === "navigate" ? await cache.match("./") : null);
    return hit || new Response("", { status: 504, statusText: "offline" });
  }
}

// الخطوط: من المحفوظ دائماً، وإلا من الشبكة بمهلة قصيرة (حتى لا تتوقف الصفحة بانتظار خط)
async function fontFile(req) {
  const rt = await caches.open(RUNTIME);
  const hit = await rt.match(req, { ignoreVary: true, ignoreSearch: false });
  if (hit) return hit;
  try {
    const res = await fetchWithin(req, 4000);
    if (res.ok || res.type === "opaque") rt.put(req, res.clone());
    return res;
  } catch {
    const isCss = new URL(req.url).hostname.endsWith("googleapis.com");
    return new Response("", { status: 200, headers: { "Content-Type": isCss ? "text/css" : "font/woff2" } });
  }
}
