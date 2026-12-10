// نقطة البداية
import { $, $$, fmtGregorian, fmtHijri, toast } from "./util.js";
import { loadPages, applyTheme, dueList, pages } from "./state.js";
import { register, show, refresh, onAfterRender, current } from "./router.js";
import { todayStr } from "./srs.js";
import { renderHome } from "./views/home.js";
import { renderReview } from "./views/review.js";
import { renderMushaf } from "./views/mushaf.js";
import { renderSettings } from "./views/settings.js";
import { renderMaps } from "./views/maps.js";
import { renderHabits, renderTracking } from "./views/habits.js";

window.__appStarted = true; // كل الملفات حُمّلت بنجاح (انظر الإصلاح الذاتي في index.html)

register("home", renderHome);
register("review", renderReview);
register("pages", renderMushaf);
register("maps", renderMaps);
register("habits", renderHabits);
register("tracking", renderTracking);
register("settings", renderSettings);

onAfterRender(() => {
  const n = dueList().length;
  const badge = $("#navBadge");
  badge.hidden = !n;
  badge.textContent = n;
});

function updateDates() {
  $("#todayLabel").textContent = fmtGregorian();
  $("#hijriLabel").textContent = fmtHijri();
}

async function init() {
  applyTheme();
  updateDates();
  $$(".tabbar button").forEach(b => b.addEventListener("click", () => show(b.dataset.view)));
  $("#openSettings").addEventListener("click", () => show("settings"));
  try {
    await loadPages();
  } catch (e) {
    console.error(e);
    toast("تعذر فتح قاعدة البيانات — أغلق النوافذ الأخرى للتطبيق وأعد التحميل", 6000);
  }
  show(location.hash.slice(1) || "home", { push: false });

  // اطلب من المتصفح عدم حذف البيانات (وملفات التطبيق المحفوظة) تلقائياً عند امتلاء المساحة
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});

  // يوم جديد أثناء فتح التطبيق: نحدّث المستحقات
  let day = todayStr();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && todayStr() !== day) {
      day = todayStr();
      updateDates();
      refresh();
    }
  });

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) setupOffline();
}

// العمل دون إنترنت: التطبيق يُفتح دائماً من ملفاته المحفوظة في الهاتف.
// عند توفر الإنترنت تُنزَّل النسخة الجديدة في الخلفية، وتُطبَّق بإعادة تحميل هادئة:
// فوراً إن فُتح التطبيق للتو، وإلا حين تغادر التطبيق (لا تقطع عليك مراجعة أو كتابة).
function setupOffline() {
  const sw = navigator.serviceWorker;
  const hadController = !!sw.controller;
  let pending = false;
  const reloadIfIdle = () => {
    if (!pending || current() === "review" || document.querySelector("dialog[open]")) return false;
    location.reload();
    return true;
  };
  sw.addEventListener("controllerchange", () => {
    if (!hadController || pending) return; // أول تثبيت: لا حاجة لإعادة التحميل
    pending = true;
    if (performance.now() < 15000 && reloadIfIdle()) return;
    toast("🔄 نسخة جديدة من التطبيق جاهزة — تُطبَّق حين تعود إليه", 4000);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") reloadIfIdle();
  });
  sw.register("sw.js")
    .then(reg => {
      // نبحث عن نسخة جديدة كلما عدت إلى التطبيق
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") reg.update().catch(() => {});
      });
    })
    .catch(() => {});
}

init().then(() => {
  try {
    sessionStorage.removeItem("qm-repaired"); // نجح التحميل: نسمح بإصلاح ذاتي جديد مستقبلاً
  } catch {}
});
