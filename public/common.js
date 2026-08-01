const storageKey = "kan-shigoto-session";
const visitKey = "kan-shigoto-visited";
const fallbackUuid = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
export const sessionId = (() => {
  const saved = localStorage.getItem(storageKey);
  if (saved) return saved;
  const created = crypto.randomUUID ? crypto.randomUUID() : fallbackUuid();
  localStorage.setItem(storageKey, created);
  return created;
})();
export const isQa = new URLSearchParams(location.search).get("qa") === "1";
export const jsonHeaders = (extra = {}) => ({
  "content-type": "application/json",
  "x-kan-shigoto-session": sessionId,
  ...(isQa ? { "x-kan-shigoto-qa": "1" } : {}),
  ...extra,
});
export const capabilityFromHash = () => {
  const value = location.hash.slice(1);
  return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : "";
};
export const sendEvent = (name, jobId = "") =>
  fetch("/api/events", {
    body: JSON.stringify({ jobId, name }),
    headers: jsonHeaders(),
    method: "POST",
  }).catch(() => undefined);
export const markVisit = (name = "visited", jobId = "") => {
  void sendEvent(name, jobId);
  if (localStorage.getItem(visitKey)) void sendEvent("returned", jobId);
  localStorage.setItem(visitKey, new Date().toISOString().slice(0, 10));
};
export const fetchJson = async (url, options = {}) => {
  const response = await fetch(url, options);
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "request_failed");
  return data;
};
export const errorText = (code) =>
  ({
    daily_limit: "今日は3件まで掲載できます。続きは明日お試しください。",
    duplicate_source: "同じ募集要項の求人札がすでにあります。",
    invalid_job: "入力を確かめてください。締切は明日から180日以内、元ページはHTTPSにしてください。",
    not_found: "編集鍵が一致しないか、求人札は削除されています。",
  })[code] || "保存できませんでした。少し待ってもう一度お試しください。";
export const copyInput = async (input, button) => {
  await navigator.clipboard.writeText(input.value);
  const prior = button.textContent;
  button.textContent = "コピー済み";
  setTimeout(() => (button.textContent = prior), 1500);
};
export const formInput = (form) => {
  const data = new FormData(form);
  return {
    applicationMethod: String(data.get("applicationMethod") || ""),
    deadline: String(data.get("deadline") || ""),
    employment: String(data.get("employment") || ""),
    museumType: String(data.get("museumType") || ""),
    organizationName: String(data.get("organizationName") || "").trim(),
    prefecture: String(data.get("prefecture") || "").trim(),
    qualification: String(data.get("qualification") || ""),
    region: String(data.get("region") || ""),
    roleTitle: String(data.get("roleTitle") || "").trim(),
    sourceUrl: String(data.get("sourceUrl") || "").trim(),
    specialties: data.getAll("specialties").map(String),
    summary: String(data.get("summary") || "").trim(),
  };
};
export const populateForm = (form, job) => {
  for (const [name, value] of Object.entries(job)) {
    if (name === "specialties") {
      for (const input of form.querySelectorAll('input[name="specialties"]')) {
        input.checked = value.includes(input.value);
      }
      continue;
    }
    const field = form.elements.namedItem(name);
    if (field) field.value = String(value);
  }
};
export const setDeadlineBounds = (form) => {
  const field = form.elements.namedItem("deadline");
  if (!(field instanceof HTMLInputElement)) return;
  const now = Date.now();
  field.min = new Date(now + 86400000).toISOString().slice(0, 10);
  field.max = new Date(now + 180 * 86400000).toISOString().slice(0, 10);
  if (!field.value) field.value = new Date(now + 30 * 86400000).toISOString().slice(0, 10);
};
