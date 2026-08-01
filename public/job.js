import { jsonHeaders, markVisit, sendEvent } from "/common.js";
const root = document.querySelector("[data-job-root]");
const jobId = root.dataset.jobId;
const slug = root.dataset.slug;
root
  .querySelector("[data-source]")
  .addEventListener("click", () => void sendEvent("source_opened", jobId));
const form = root.querySelector("[data-report-form]");
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const state = form.querySelector("[data-report-state]");
  state.textContent = "報告を送っています…";
  try {
    const response = await fetch(`/api/jobs/${slug}/report`, {
      body: JSON.stringify({ reason: String(new FormData(form).get("reason") || "") }),
      headers: jsonHeaders(),
      method: "POST",
    });
    if (!response.ok) throw new Error();
    state.textContent = "報告を受け付けました。";
    form.querySelector("button").disabled = true;
  } catch {
    state.textContent = "報告を送れませんでした。時間を置いてお試しください。";
  }
});
markVisit("job_opened", jobId);
