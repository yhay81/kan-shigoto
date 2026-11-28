import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  app,
  eventNames,
  scheduled,
  validHttpsUrl,
  validJobInput,
  type Bindings,
} from "../src/worker";

const pathOf = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
const migrationPath = pathOf("../migrations/0001_jobs.sql");
const origin = "https://kan-shigoto.yhay81.com";
const requestOrigin = "http://localhost";
const primarySession = "a2d0e2f2-66fd-4fd4-8e87-b0ef67ad194a";
const session = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const plusDays = (count: number) =>
  new Date(Date.now() + count * 86400000).toISOString().slice(0, 10);
const job = {
  applicationMethod: "online" as const,
  deadline: plusDays(30),
  employment: "fixed" as const,
  museumType: "history" as const,
  organizationName: "星見市立歴史博物館",
  prefecture: "東京都",
  qualification: "required" as const,
  region: "kanto" as const,
  roleTitle: "学芸員（近現代史）",
  sourceUrl: "https://example.com/recruit/curator",
  specialties: ["curation", "research", "education"] as const,
  summary: "展示企画、資料調査、教育普及を担当します。",
};
let miniflare: Miniflare;
let bindings: Bindings;
const jsonRequest = (
  body: unknown,
  options: {
    capability?: string;
    method?: string;
    origin?: string;
    qa?: boolean;
    reporterIp?: string;
    session?: string;
    type?: string;
    length?: number;
  } = {},
): RequestInit => {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  const headers: Record<string, string> = {
    "content-length": String(options.length ?? new TextEncoder().encode(raw).byteLength),
    "content-type": options.type ?? "application/json",
    origin: options.origin ?? requestOrigin,
    "x-kan-shigoto-qa": options.qa ? "1" : "0",
    "x-kan-shigoto-session": options.session ?? primarySession,
  };
  if (options.capability) headers["x-kan-shigoto-capability"] = options.capability;
  if (options.reporterIp) headers["cf-connecting-ip"] = options.reporterIp;
  return { body: raw, headers, method: options.method ?? "POST" };
};
const createJob = async (
  options: { input?: Record<string, unknown>; qa?: boolean; session?: string } = {},
) => {
  const response = await app.request(
    "/api/jobs",
    jsonRequest(options.input ?? job, options),
    bindings,
  );
  expect(response.status, await response.clone().text()).toBe(201);
  const payload = await response.json<{
    editUrl: string;
    jobId: string;
    publicUrl: string;
    slug: string;
  }>();
  return {
    capability: new URL(payload.editUrl).hash.slice(1),
    id: payload.jobId,
    payload,
    slug: payload.slug,
  };
};
beforeEach(async () => {
  miniflare = new Miniflare({
    workers: [
      {
        config: {
          name: "",
          compatibilityDate: "2026-07-27",
          env: { DB: { type: "d1", id: "kan-shigoto-test" } },
          manifest: {
            mainModule: "index.mjs",
            modules: {
              "index.mjs": {
                type: "esm",
                contents: "export default { fetch() { return new Response('test') } }",
              },
            },
          },
        },
      },
    ],
  });
  const database = await miniflare.getD1Database("DB");
  const migration = await readFile(migrationPath, "utf8");
  for (const statement of migration
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean))
    await database.prepare(statement).run();
  bindings = {
    ASSETS: { fetch: async () => new Response("asset") } as unknown as Fetcher,
    DB: database as unknown as D1Database,
    REPORT_HASH_KEY: "test-report-hmac-key-000000000000000000000000000000000000",
  };
});
afterEach(async () => miniflare.dispose());

describe("pages", () => {
  it.each([
    ["/", 'class="gallery-scene"', `${origin}/`],
    ["/guide", "札で比べ、正本で決める", `${origin}/guide`],
    ["/privacy", "応募者情報を預からない", `${origin}/privacy`],
  ])("%s", async (path, marker, canonical) => {
    const response = await app.request(path, undefined, bindings);
    const body = await response.text();
    expect(response.status).toBe(200);
    expect(body).toContain(marker);
    expect(body).toContain(`href="${canonical}" rel="canonical"`);
    expect(response.headers.get("content-security-policy")).toContain("style-src 'self'");
    expect(response.headers.get("content-security-policy")).not.toContain("unsafe-inline");
    expect(body).not.toMatch(/成功条件|市場スコア|公開実験|収益性/);
  });
  it("visual contract", async () => {
    const body = await (await app.request("/", undefined, bindings)).text();
    for (const marker of [
      'class="frame frame-one"',
      'class="museum-door"',
      'class="deadline-stamp"',
    ])
      expect(body).toContain(marker);
    expect(body).toContain("締切から、次の展示室へ。");
  });
  it("empty directory and editor", async () => {
    expect(await (await app.request("/list", undefined, bindings)).text()).toContain(
      "条件に合う求人札はありません",
    );
    const edit = await app.request("/edit/AbcdEfgh_123", undefined, bindings);
    expect(edit.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect((await app.request("/edit/short", undefined, bindings)).status).toBe(404);
  });
  it("health", async () => {
    expect(await (await app.request("/health", undefined, bindings)).json()).toEqual({
      ok: true,
      reporting: true,
    });
  });
});

describe("validation", () => {
  it("accepts valid job", () => expect(validJobInput(job)).toBe(true));
  it.each([
    "http://example.com/job",
    "https://user:pass@example.com/job",
    "https://example.com:444/job",
    "https://localhost/job",
    "https://service.local/job",
    "https://127.0.0.1/job",
    "https://[::1]/job",
    "bad",
  ])("rejects url %s", (url) => {
    expect(validHttpsUrl(url)).toBe(false);
    expect(validJobInput({ ...job, sourceUrl: url })).toBe(false);
  });
  it.each([
    ["organizationName", ""],
    ["organizationName", "a".repeat(81)],
    ["roleTitle", "https://bad.example"],
    ["summary", "a".repeat(301)],
    ["prefecture", "東"],
    ["region", "overseas"],
    ["museumType", "zoo"],
    ["employment", "volunteer"],
    ["qualification", "unknown"],
    ["applicationMethod", "email"],
    ["specialties", []],
    ["specialties", ["research", "research"]],
    ["specialties", ["unknown"]],
    ["deadline", plusDays(0)],
    ["deadline", plusDays(181)],
  ])("rejects %s", (key, value) => expect(validJobInput({ ...job, [key]: value })).toBe(false));
  it("rejects exact shape errors", () => {
    expect(validJobInput({ ...job, extra: true })).toBe(false);
    const { summary: _summary, ...missing } = job;
    expect(validJobInput(missing)).toBe(false);
  });
});

describe("lifecycle", () => {
  it("creates hashed capability and public detail", async () => {
    const created = await createJob();
    expect(created.slug).toMatch(/^[A-Za-z0-9_-]{12}$/);
    expect(created.capability).toHaveLength(43);
    const row = await bindings.DB.prepare("SELECT capability_hash FROM jobs WHERE id = ?")
      .bind(created.id)
      .first<{ capability_hash: string }>();
    expect(row?.capability_hash).toMatch(/^[0-9a-f]{64}$/);
    expect((await app.request(`/jobs/${created.slug}`, undefined, bindings)).status).toBe(200);
  });
  it("authorizes editor", async () => {
    const created = await createJob();
    const good = await app.request(
      `/api/jobs/${created.slug}`,
      { headers: { "x-kan-shigoto-capability": created.capability } },
      bindings,
    );
    expect(good.status).toBe(200);
    const bad = await app.request(
      `/api/jobs/${created.slug}`,
      { headers: { "x-kan-shigoto-capability": "A".repeat(43) } },
      bindings,
    );
    expect(bad.status).toBe(404);
  });
  it("searches and preserves filters", async () => {
    const created = await createJob();
    const body = await (
      await app.request(
        "/list?q=%E6%98%9F%E8%A6%8B&region=kanto&type=history&employment=fixed&qualification=required",
        undefined,
        bindings,
      )
    ).text();
    expect(body).toContain(created.slug);
    for (const value of ["kanto", "history", "fixed", "required"])
      expect(body).toContain(`selected="" value="${value}"`);
    expect(
      await (await app.request("/list?region=kyushu", undefined, bindings)).text(),
    ).not.toContain(created.slug);
  });
  it("rejects duplicate source", async () => {
    const created = await createJob();
    const response = await app.request(
      "/api/jobs",
      jsonRequest(job, { session: session(2) }),
      bindings,
    );
    expect(response.status).toBe(409);
    expect((await response.json<{ slug: string }>()).slug).toBe(created.slug);
  });
  it("updates closes reopens and deletes", async () => {
    const created = await createJob();
    const options = (body: unknown, method = "POST") =>
      jsonRequest(body, { capability: created.capability, method });
    expect(
      (await app.request(`/api/jobs/${created.slug}/close`, options({}), bindings)).status,
    ).toBe(200);
    expect((await app.request(`/jobs/${created.slug}`, undefined, bindings)).status).toBe(404);
    expect(
      (
        await app.request(
          `/api/jobs/${created.slug}`,
          options({ ...job, roleTitle: "主任学芸員" }, "PUT"),
          bindings,
        )
      ).status,
    ).toBe(200);
    expect(
      await (await app.request(`/jobs/${created.slug}`, undefined, bindings)).text(),
    ).toContain("主任学芸員");
    expect(
      (
        await app.request(
          `/api/jobs/${created.slug}`,
          {
            headers: {
              "x-kan-shigoto-capability": created.capability,
              "x-kan-shigoto-session": primarySession,
            },
            method: "DELETE",
          },
          bindings,
        )
      ).status,
    ).toBe(204);
  });
  it("limits three creates", async () => {
    for (let index = 0; index < 3; index++)
      await createJob({ input: { ...job, sourceUrl: `https://example.com/job/${index}` } });
    expect(
      (
        await app.request(
          "/api/jobs",
          jsonRequest({ ...job, sourceUrl: "https://example.com/job/4" }),
          bindings,
        )
      ).status,
    ).toBe(429);
  });
  it.each([
    [{ origin: "https://evil.example" }, 400],
    [{ type: "text/plain" }, 400],
    [{ length: 9000 }, 400],
    [{ session: "bad" }, 400],
  ])("request boundary", async (options, status) => {
    expect((await app.request("/api/jobs", jsonRequest(job, options), bindings)).status).toBe(
      status,
    );
  });
  it("sitemap", async () => {
    const created = await createJob();
    const body = await (await app.request("/sitemap.xml", undefined, bindings)).text();
    expect(body.match(/<url>/g)).toHaveLength(5);
    expect(body).toContain(`${origin}/jobs/${created.slug}`);
  });
});

describe("reports events retention", () => {
  it("hides on three independent reports and update clears", async () => {
    const created = await createJob();
    for (let index = 1; index <= 3; index++) {
      const response = await app.request(
        `/api/jobs/${created.slug}/report`,
        jsonRequest(
          { reason: "closed" },
          { reporterIp: `203.0.113.${index}`, session: session(index) },
        ),
        bindings,
      );
      expect(response.status).toBe(202);
    }
    expect((await app.request(`/jobs/${created.slug}`, undefined, bindings)).status).toBe(404);
    expect(
      (
        await app.request(
          `/api/jobs/${created.slug}`,
          jsonRequest(job, { capability: created.capability, method: "PUT" }),
          bindings,
        )
      ).status,
    ).toBe(200);
    expect(await bindings.DB.prepare("SELECT COUNT(*) AS count FROM job_reports").first()).toEqual({
      count: 0,
    });
  });
  it.each(["visited", "directory_searched", "job_opened", "source_opened", "returned"])(
    "browser event %s",
    async (name) => {
      expect(
        (await app.request("/api/events", jsonRequest({ jobId: "", name }, { qa: true }), bindings))
          .status,
      ).toBe(202);
    },
  );
  it("rejects server event spoofing", async () => {
    expect(
      (await app.request("/api/events", jsonRequest({ jobId: "", name: "job_created" }), bindings))
        .status,
    ).toBe(400);
  });
  it("retains bounded state", async () => {
    const created = await createJob();
    const old = Math.floor(Date.now() / 1000) - 50 * 86400;
    await bindings.DB.prepare("UPDATE jobs SET status = 'closed', updated_at = ? WHERE id = ?")
      .bind(old, created.id)
      .run();
    await bindings.DB.prepare("UPDATE product_events SET created_at = ?").bind(old).run();
    await scheduled({} as ScheduledController, bindings, {} as ExecutionContext);
    expect(await bindings.DB.prepare("SELECT COUNT(*) AS count FROM jobs").first()).toEqual({
      count: 0,
    });
    expect(
      await bindings.DB.prepare("SELECT COUNT(*) AS count FROM product_events").first(),
    ).toEqual({ count: 0 });
  });
  it("release assets", async () => {
    const [worker, scripts, styles, sw, manifest, og, metrics] = await Promise.all([
      readFile(pathOf("../src/worker.tsx"), "utf8"),
      Promise.all(
        ["app.js", "common.js", "directory.js", "edit.js", "job.js", "sw.js"].map((name) =>
          readFile(pathOf(`../public/${name}`), "utf8"),
        ),
      ).then((files) => files.join("\n")),
      readFile(pathOf("../public/styles.css"), "utf8"),
      readFile(pathOf("../public/sw.js"), "utf8"),
      readFile(pathOf("../public/manifest.webmanifest"), "utf8"),
      readFile(pathOf("../public/og.png")),
      readFile(pathOf("../ops/product-metrics.sql"), "utf8"),
    ]);
    expect(`${worker}\n${scripts}`).not.toMatch(/\son[a-z]+\s*=/i);
    expect(styles).toContain("clamp(1.75rem, 3.2vw, 2rem)");
    expect(styles).toContain("@media print");
    expect(sw).not.toContain('"/list"');
    expect(sw).not.toContain('"/jobs/"');
    expect(JSON.parse(manifest).name).toBe("館しごと");
    expect(og.byteLength).toBeGreaterThan(50000);
    expect(metrics).toContain("WHERE is_qa = 0");
    expect([...eventNames]).toHaveLength(10);
  });
});
