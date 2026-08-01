/** @jsxImportSource hono/jsx */
import { Hono } from "hono";
import { html } from "hono/html";
import type { Child } from "hono/jsx";
import { jsxRenderer } from "hono/jsx-renderer";
import { secureHeaders } from "hono/secure-headers";

export type Bindings = {
  ASSETS: Fetcher;
  DB: D1Database;
  REPORT_HASH_KEY?: string;
};

type Variables = { requestId: string };
type Region =
  | "chubu"
  | "chugoku"
  | "hokkaido"
  | "kansai"
  | "kanto"
  | "kyushu"
  | "shikoku"
  | "tohoku";
type MuseumType = "archive" | "art" | "cultural" | "history" | "nature" | "other" | "science";
type Employment = "contract" | "fixed" | "part_time" | "permanent" | "temporary";
type Qualification = "none" | "preferred" | "required";
type ApplicationMethod = "online" | "other" | "post";
type Specialty =
  | "administration"
  | "archive"
  | "conservation"
  | "curation"
  | "digital"
  | "education"
  | "exhibition"
  | "research";

type JobInput = {
  applicationMethod: ApplicationMethod;
  deadline: string;
  employment: Employment;
  museumType: MuseumType;
  organizationName: string;
  prefecture: string;
  qualification: Qualification;
  region: Region;
  roleTitle: string;
  sourceUrl: string;
  specialties: Specialty[];
  summary: string;
};

type JobRow = {
  application_method: ApplicationMethod;
  created_at: number;
  deadline: string;
  employment: Employment;
  id: string;
  museum_type: MuseumType;
  organization_name: string;
  prefecture: string;
  qualification: Qualification;
  region: Region;
  report_count: number;
  role_title: string;
  slug: string;
  source_url: string;
  specialties: string;
  status: "active" | "closed" | "hidden";
  summary: string;
  updated_at: number;
};

type Filters = {
  employment: string;
  museumType: string;
  qualification: string;
  query: string;
  region: string;
  soon: boolean;
};

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();
const canonicalOrigin = "https://kan-shigoto.yhay81.com";
const eventLifetime = 45 * 86400;
const inactiveLifetime = 30 * 86400;
const eventNames = new Set([
  "visited",
  "directory_searched",
  "job_created",
  "job_opened",
  "source_opened",
  "job_updated",
  "job_closed",
  "job_deleted",
  "job_reported",
  "returned",
]);
const browserEventNames = new Set([
  "visited",
  "directory_searched",
  "job_opened",
  "source_opened",
  "returned",
]);
const regionLabels: Record<Region, string> = {
  chubu: "中部",
  chugoku: "中国",
  hokkaido: "北海道",
  kansai: "関西",
  kanto: "関東",
  kyushu: "九州・沖縄",
  shikoku: "四国",
  tohoku: "東北",
};
const museumLabels: Record<MuseumType, string> = {
  archive: "資料館・文書館",
  art: "美術館",
  cultural: "文化財",
  history: "歴史・人文",
  nature: "自然・生物",
  other: "その他",
  science: "科学館",
};
const employmentLabels: Record<Employment, string> = {
  contract: "業務委託・その他",
  fixed: "任期付・契約",
  part_time: "非常勤・パート",
  permanent: "正規・常勤",
  temporary: "派遣",
};
const qualificationLabels: Record<Qualification, string> = {
  none: "資格不問",
  preferred: "学芸員資格歓迎",
  required: "学芸員資格必須",
};
const applicationLabels: Record<ApplicationMethod, string> = {
  online: "オンライン",
  other: "募集要項で確認",
  post: "郵送・持参",
};
const specialtyLabels: Record<Specialty, string> = {
  administration: "運営・事務",
  archive: "収蔵・アーカイブ",
  conservation: "保存・文化財",
  curation: "展示企画",
  digital: "デジタル",
  education: "教育普及",
  exhibition: "展示制作",
  research: "調査研究",
};
const regions = new Set(Object.keys(regionLabels));
const museumTypes = new Set(Object.keys(museumLabels));
const employments = new Set(Object.keys(employmentLabels));
const qualifications = new Set(Object.keys(qualificationLabels));
const methods = new Set(Object.keys(applicationLabels));
const specialtyValues = new Set(Object.keys(specialtyLabels));
const reportReasons = new Set(["closed", "harmful", "impersonation", "other"]);
const sessionPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const slugPattern = /^[A-Za-z0-9_-]{12}$/;
const capabilityPattern = /^[A-Za-z0-9_-]{43}$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const exactJobKeys = [
  "applicationMethod",
  "deadline",
  "employment",
  "museumType",
  "organizationName",
  "prefecture",
  "qualification",
  "region",
  "roleTitle",
  "sourceUrl",
  "specialties",
  "summary",
];

const nowSeconds = () => Math.floor(Date.now() / 1000);
const day = () => new Date().toISOString().slice(0, 10);
const containsControl = (value: string) =>
  Array.from(value).some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < 32 || code === 127;
  });
const plainLine = (value: unknown, minimum: number, maximum: number) =>
  typeof value === "string" &&
  value === value.trim() &&
  value.length >= minimum &&
  value.length <= maximum &&
  !containsControl(value) &&
  !/(?:https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b0\d{1,4}-?\d{2,4}-?\d{3,4}\b)/iu.test(value);
const plainSummary = (value: unknown) =>
  typeof value === "string" &&
  value === value.trim() &&
  value.length <= 300 &&
  !containsControl(value.replaceAll("\n", "")) &&
  !/(?:https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b0\d{1,4}-?\d{2,4}-?\d{3,4}\b)/iu.test(value);
const isExactObject = (value: unknown, keys: string[]) =>
  Boolean(
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).sort().join("|") === [...keys].sort().join("|"),
  );
const validHttpsUrl = (value: unknown) => {
  if (typeof value !== "string" || value.length > 500) return false;
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (!url.port || url.port === "443") &&
      hostname.length <= 253 &&
      hostname !== "localhost" &&
      hostname !== "0.0.0.0" &&
      hostname !== "::1" &&
      !hostname.endsWith(".local") &&
      !hostname.endsWith(".internal") &&
      !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname) &&
      !hostname.includes(":")
    );
  } catch {
    return false;
  }
};
const normalizeUrl = (value: string) => {
  const url = new URL(value);
  url.hash = "";
  return url.toString();
};
const dateNumber = (value: string) => {
  if (!datePattern.test(value)) return Number.NaN;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value
    ? parsed
    : Number.NaN;
};
const validDeadline = (value: unknown) => {
  if (typeof value !== "string") return false;
  const parsed = dateNumber(value);
  const today = dateNumber(day());
  return Number.isFinite(parsed) && parsed >= today + 86400000 && parsed <= today + 180 * 86400000;
};
const validJobInput = (value: unknown): value is JobInput => {
  if (!isExactObject(value, exactJobKeys)) return false;
  const input = value as Partial<JobInput>;
  return Boolean(
    plainLine(input.organizationName, 1, 80) &&
    plainLine(input.roleTitle, 1, 80) &&
    plainSummary(input.summary) &&
    plainLine(input.prefecture, 2, 8) &&
    regions.has(String(input.region)) &&
    museumTypes.has(String(input.museumType)) &&
    employments.has(String(input.employment)) &&
    qualifications.has(String(input.qualification)) &&
    methods.has(String(input.applicationMethod)) &&
    Array.isArray(input.specialties) &&
    input.specialties.length >= 1 &&
    input.specialties.length <= 5 &&
    new Set(input.specialties).size === input.specialties.length &&
    input.specialties.every((specialty) => specialtyValues.has(String(specialty))) &&
    validHttpsUrl(input.sourceUrl) &&
    validDeadline(input.deadline),
  );
};
const parseJson = async (request: Request, maximum: number): Promise<unknown> => {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maximum) throw new Error("body_too_large");
  return JSON.parse(raw);
};
const validBoundary = (request: Request, maximum: number) => {
  const origin = request.headers.get("origin");
  const requestOrigin = new URL(request.url).origin;
  const contentType = request.headers.get("content-type") ?? "";
  const length = Number(request.headers.get("content-length") ?? "0");
  return (
    (!origin || origin === requestOrigin) &&
    contentType.toLowerCase().startsWith("application/json") &&
    Number.isFinite(length) &&
    length <= maximum
  );
};
const randomBase64Url = (bytes: number) => {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  let binary = "";
  for (const value of data) binary += String.fromCharCode(value);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
};
const sha256 = async (value: string) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};
const reportFingerprint = async (
  request: Request,
  secret: string | undefined,
  jobId: string,
  sessionId: string,
) => {
  if (!secret || secret.length < 32) return "";
  const hostname = new URL(request.url).hostname;
  const network =
    request.headers.get("cf-connecting-ip")?.trim() ||
    (hostname === "localhost" || hostname === "127.0.0.1" ? `local:${sessionId}` : "");
  if (!network || network.length > 64) return "";
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { hash: "SHA-256", name: "HMAC" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${jobId}\u0000${network}`),
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};
const sessionFrom = (request: Request) => {
  const value = request.headers.get("x-kan-shigoto-session") ?? "";
  return sessionPattern.test(value) ? value.toLowerCase() : "";
};
const qaFrom = (request: Request) => (request.headers.get("x-kan-shigoto-qa") === "1" ? 1 : 0);
const insertEvent = (
  database: D1Database,
  name: string,
  sessionId: string,
  jobId: string,
  isQa: number,
) =>
  database
    .prepare(
      `INSERT INTO product_events (name, session_id, job_id, day, created_at, is_qa)
       VALUES (?, ?, NULLIF(?, ''), ?, ?, ?)`,
    )
    .bind(name, sessionId, jobId, day(), nowSeconds(), isQa)
    .run();
const jobSelect = `SELECT id, slug, organization_name, role_title, summary, region, prefecture,
  museum_type, employment, qualification, specialties, application_method, source_url, deadline,
  status, report_count, created_at, updated_at FROM jobs`;
const findJob = (database: D1Database, slug: string, publicOnly = false) =>
  database
    .prepare(
      `${jobSelect} WHERE slug = ?${publicOnly ? " AND status = 'active' AND deadline >= ?" : ""}`,
    )
    .bind(...(publicOnly ? [slug, day()] : [slug]))
    .first<JobRow>();
const authorizedJob = async (request: Request, database: D1Database, slug: string) => {
  const capability = request.headers.get("x-kan-shigoto-capability") ?? "";
  if (!capabilityPattern.test(capability)) return null;
  return database
    .prepare(`${jobSelect} WHERE slug = ? AND capability_hash = ?`)
    .bind(slug, await sha256(capability))
    .first<JobRow>();
};
const rowToInput = (row: JobRow): JobInput => ({
  applicationMethod: row.application_method,
  deadline: row.deadline,
  employment: row.employment,
  museumType: row.museum_type,
  organizationName: row.organization_name,
  prefecture: row.prefecture,
  qualification: row.qualification,
  region: row.region,
  roleTitle: row.role_title,
  sourceUrl: row.source_url,
  specialties: JSON.parse(row.specialties) as Specialty[],
  summary: row.summary,
});
const filtersFrom = (url: URL): Filters => ({
  employment: employments.has(url.searchParams.get("employment") ?? "")
    ? (url.searchParams.get("employment") ?? "")
    : "",
  museumType: museumTypes.has(url.searchParams.get("type") ?? "")
    ? (url.searchParams.get("type") ?? "")
    : "",
  qualification: qualifications.has(url.searchParams.get("qualification") ?? "")
    ? (url.searchParams.get("qualification") ?? "")
    : "",
  query: (url.searchParams.get("q") ?? "").trim().slice(0, 80),
  region: regions.has(url.searchParams.get("region") ?? "")
    ? (url.searchParams.get("region") ?? "")
    : "",
  soon: url.searchParams.get("soon") === "1",
});
const listJobs = (database: D1Database, filters: Filters) => {
  const where = ["status = 'active'", "deadline >= ?"];
  const values: unknown[] = [day()];
  if (filters.query) {
    where.push("(organization_name LIKE ? OR role_title LIKE ? OR prefecture LIKE ?)");
    const query = `%${filters.query.replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
    values.push(query, query, query);
  }
  if (filters.region) {
    where.push("region = ?");
    values.push(filters.region);
  }
  if (filters.museumType) {
    where.push("museum_type = ?");
    values.push(filters.museumType);
  }
  if (filters.employment) {
    where.push("employment = ?");
    values.push(filters.employment);
  }
  if (filters.qualification) {
    where.push("qualification = ?");
    values.push(filters.qualification);
  }
  if (filters.soon) {
    const soon = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    where.push("deadline <= ?");
    values.push(soon);
  }
  return database
    .prepare(
      `${jobSelect} WHERE ${where.join(" AND ")} ORDER BY deadline ASC, updated_at DESC LIMIT 100`,
    )
    .bind(...values)
    .all<JobRow>();
};

const Logo = () => (
  <span class="logo-mark" aria-hidden="true">
    <i></i>
    <i></i>
    <i></i>
  </span>
);
const Layout = (props: {
  children: Child;
  description: string;
  noindex?: boolean;
  path?: string;
  title: string;
}) => {
  const url = `${canonicalOrigin}${props.path ?? "/"}`;
  return (
    <html lang="ja">
      <head>
        <meta charset="utf-8" />
        <meta content="width=device-width, initial-scale=1" name="viewport" />
        <meta content="#f2eee4" name="theme-color" />
        <meta content={props.description} name="description" />
        {props.noindex && <meta content="noindex,nofollow" name="robots" />}
        <meta content="website" property="og:type" />
        <meta content={props.title} property="og:title" />
        <meta content={props.description} property="og:description" />
        <meta content={`${canonicalOrigin}/og.png`} property="og:image" />
        <meta
          content="美術館の展示壁に求人票と締切札が並び、次の仕事へ続く入口を示す"
          property="og:image:alt"
        />
        <meta content={url} property="og:url" />
        <meta content="館しごと" property="og:site_name" />
        <meta content="summary_large_image" name="twitter:card" />
        <link href={url} rel="canonical" />
        <link href="/favicon.png" rel="icon" type="image/png" />
        <link href="/manifest.webmanifest" rel="manifest" />
        <link href="/styles.css" rel="stylesheet" />
        <title>{props.title}</title>
      </head>
      <body>
        <a class="skip-link" href="#main">
          本文へ移動
        </a>
        <header class="site-header">
          <a class="brand" href="/" aria-label="館しごと ホーム">
            <Logo />
            <span>館しごと</span>
          </a>
          <nav aria-label="ページ">
            <a href="/list">求人を探す</a>
            <a href="/guide">使い方</a>
            <a href="/privacy">安全と保存</a>
          </nav>
        </header>
        {props.children}
        <footer>
          <a class="brand" href="/">
            <Logo />
            <span>館しごと</span>
          </a>
          <p>締切から、次の展示室へ。</p>
          <nav aria-label="フッター">
            <a href="/list">求人を探す</a>
            <a href="/guide">使い方</a>
            <a href="/privacy">安全と保存</a>
            <a href="https://github.com/yhay81/kan-shigoto">GitHub</a>
          </nav>
        </footer>
      </body>
    </html>
  );
};
const Options = (props: {
  current?: string;
  labels: Record<string, string>;
  placeholder?: string;
}) => (
  <>
    {props.placeholder && (
      <option selected={!props.current} value="">
        {props.placeholder}
      </option>
    )}
    {Object.entries(props.labels).map(([value, label]) => (
      <option selected={props.current === value} value={value}>
        {label}
      </option>
    ))}
  </>
);
const JobForm = (props: { editing?: boolean }) => (
  <form class="job-form" data-job-form>
    <label>
      <span>施設・団体名</span>
      <input maxLength={80} name="organizationName" required placeholder="○○市立歴史博物館" />
    </label>
    <label>
      <span>職名</span>
      <input maxLength={80} name="roleTitle" required placeholder="学芸員（近現代史）" />
    </label>
    <label>
      <span>地域</span>
      <select name="region">
        <Options labels={regionLabels} />
      </select>
    </label>
    <label>
      <span>都道府県</span>
      <input maxLength={8} minLength={2} name="prefecture" required placeholder="東京都" />
    </label>
    <label>
      <span>館種</span>
      <select name="museumType">
        <Options labels={museumLabels} />
      </select>
    </label>
    <label>
      <span>雇用形態</span>
      <select name="employment">
        <Options labels={employmentLabels} />
      </select>
    </label>
    <label>
      <span>資格</span>
      <select name="qualification">
        <Options labels={qualificationLabels} />
      </select>
    </label>
    <label>
      <span>応募方法</span>
      <select name="applicationMethod">
        <Options labels={applicationLabels} />
      </select>
    </label>
    <label>
      <span>締切</span>
      <input name="deadline" required type="date" />
    </label>
    <fieldset class="span-two specialty-picker">
      <legend>主な仕事（5つまで）</legend>
      {Object.entries(specialtyLabels).map(([value, label]) => (
        <label class="check-chip">
          <input name="specialties" type="checkbox" value={value} />
          <span>{label}</span>
        </label>
      ))}
    </fieldset>
    <label class="span-two">
      <span>短い要約</span>
      <textarea
        maxLength={300}
        name="summary"
        rows={4}
        placeholder="展示企画、資料調査、教育普及を担当。詳細な応募資格と提出物は元の募集要項で確認してください。"
      ></textarea>
    </label>
    <label class="span-two">
      <span>元のHTTPS募集要項</span>
      <input
        maxLength={500}
        name="sourceUrl"
        required
        placeholder="https://example.jp/recruit/curator"
        type="url"
      />
      <small>
        施設、自治体、財団、求人データベース等の公開募集要項。本文や連絡先は転載しません。
      </small>
    </label>
    <p class="form-state span-two" data-form-state aria-live="polite"></p>
    <div class="form-actions span-two">
      <button class="primary-button" type="submit">
        {props.editing ? "変更を公開する" : "求人札を載せる"}
      </button>
    </div>
  </form>
);
const GalleryScene = () => (
  <div
    class="gallery-scene"
    aria-label="展示壁に求人票、専門分野、締切札が並び、次の仕事への入口が開く"
  >
    <span class="frame frame-one">
      <small>学芸員</small>
      <b>調査研究</b>
      <i>9/15</i>
    </span>
    <span class="frame frame-two">
      <small>文化財</small>
      <b>保存・活用</b>
      <i>8/31</i>
    </span>
    <span class="museum-door">
      <i></i>
      <b>OPEN</b>
    </span>
    <span class="floor-line"></span>
  </div>
);
const Home = () => (
  <Layout
    description="学芸員・文化財・ミュージアム求人を、締切、地域、館種、雇用形態、専門業務から探す。"
    title="館しごと｜学芸員・ミュージアム求人を締切から探す"
  >
    <main id="main">
      <section class="hero">
        <div class="hero-copy">
          <p class="eyebrow">MUSEUM JOB LABELS</p>
          <h1>締切と専門から、館の仕事を探す</h1>
          <p>散らばった募集を小さな求人札に整え、応募前の比較から元の募集要項までをつなぎます。</p>
          <div class="hero-actions">
            <a class="primary-button" href="/list">
              求人札を見る
            </a>
            <a class="quiet-button" href="#post">
              求人札を載せる
            </a>
          </div>
        </div>
        <GalleryScene />
      </section>
      <section class="label-strip" aria-label="比較項目">
        <span>地域</span>
        <span>館種</span>
        <span>雇用</span>
        <span>資格</span>
        <span>専門</span>
        <span>締切</span>
      </section>
      <section class="post-section" id="post">
        <header class="section-heading">
          <div>
            <p class="section-kicker">ADD A LABEL</p>
            <h2>公開中の募集要項を札にする</h2>
            <p>応募者情報は集めません。比較項目を整え、正本の募集要項へ案内します。</p>
          </div>
          <div class="deadline-stamp" aria-hidden="true">
            <b>期限</b>
            <span>180日以内</span>
          </div>
        </header>
        <JobForm />
      </section>
      <dialog data-result-dialog>
        <button class="dialog-close" data-dialog-close type="button" aria-label="閉じる">
          ×
        </button>
        <div class="result-wall" aria-hidden="true">
          <i></i>
          <i></i>
          <span></span>
        </div>
        <p class="section-kicker">LABEL IS OPEN</p>
        <h2>求人札を公開しました</h2>
        <p>
          公開URLは共有できます。編集URLは変更・終了・削除に使うため、自分だけで保存してください。
        </p>
        <label>
          <span>公開URL</span>
          <input data-public-url readonly />
        </label>
        <button class="quiet-button" data-copy="public" type="button">
          コピー
        </button>
        <label>
          <span>編集URL</span>
          <input data-edit-url readonly />
        </label>
        <button class="quiet-button" data-copy="edit" type="button">
          コピー
        </button>
        <div class="dialog-actions">
          <a class="primary-button" data-open-public>
            公開札を見る
          </a>
          <a class="quiet-button" data-open-editor>
            編集画面へ
          </a>
        </div>
      </dialog>
    </main>
    <script src="/app.js" type="module"></script>
  </Layout>
);
const JobCard = (props: { row: JobRow }) => {
  const input = rowToInput(props.row);
  return (
    <article class="job-card" data-job={props.row.id}>
      <div class="card-rail">
        <span>{input.prefecture}</span>
        <time datetime={input.deadline}>{input.deadline}</time>
      </div>
      <p class="museum-kind">{museumLabels[input.museumType]}</p>
      <h2>
        <a href={`/jobs/${props.row.slug}`}>{input.roleTitle}</a>
      </h2>
      <p class="organization">{input.organizationName}</p>
      <dl>
        <div>
          <dt>雇用</dt>
          <dd>{employmentLabels[input.employment]}</dd>
        </div>
        <div>
          <dt>資格</dt>
          <dd>{qualificationLabels[input.qualification]}</dd>
        </div>
      </dl>
      <div class="tag-row">
        {input.specialties.slice(0, 4).map((value) => (
          <span>{specialtyLabels[value]}</span>
        ))}
      </div>
      <a class="card-link" href={`/jobs/${props.row.slug}`}>
        求人札を見る <span aria-hidden="true">→</span>
      </a>
    </article>
  );
};
const Directory = (props: { filters: Filters; rows: JobRow[] }) => (
  <Layout
    description="学芸員・文化財・ミュージアム求人を地域、館種、雇用、資格、締切から絞り込む。"
    path="/list"
    title="求人を探す｜館しごと"
  >
    <main class="directory-page" data-directory-root id="main">
      <header class="page-intro">
        <div class="page-symbol search" aria-hidden="true">
          <i></i>
          <i></i>
          <i></i>
        </div>
        <div>
          <p class="eyebrow">FIND A LABEL</p>
          <h1>締切の近い館の仕事</h1>
          <p>地域と専門を見比べ、必ず元の募集要項で条件を確かめます。</p>
        </div>
      </header>
      <form action="/list" class="filter-bar" method="get">
        <label class="search-field">
          <span>施設・職名・都道府県</span>
          <input
            maxLength={80}
            name="q"
            value={props.filters.query}
            placeholder="美術館、学芸員、東京都"
          />
        </label>
        <label>
          <span>地域</span>
          <select name="region">
            <Options
              current={props.filters.region}
              labels={regionLabels}
              placeholder="すべての地域"
            />
          </select>
        </label>
        <label>
          <span>館種</span>
          <select name="type">
            <Options
              current={props.filters.museumType}
              labels={museumLabels}
              placeholder="すべての館種"
            />
          </select>
        </label>
        <label>
          <span>雇用</span>
          <select name="employment">
            <Options
              current={props.filters.employment}
              labels={employmentLabels}
              placeholder="すべての雇用"
            />
          </select>
        </label>
        <label>
          <span>資格</span>
          <select name="qualification">
            <Options
              current={props.filters.qualification}
              labels={qualificationLabels}
              placeholder="すべての条件"
            />
          </select>
        </label>
        <label class="check-line">
          <input checked={props.filters.soon} name="soon" type="checkbox" value="1" />
          <span>7日以内に締切</span>
        </label>
        <button class="primary-button" type="submit">
          絞り込む
        </button>
      </form>
      <div class="directory-heading">
        <div>
          <p class="section-kicker">OPEN LABELS</p>
          <h2>
            {props.rows.length ? `${props.rows.length}件の求人札` : "条件に合う求人札はありません"}
          </h2>
        </div>
        <a class="quiet-button" href="/#post">
          求人札を載せる
        </a>
      </div>
      {props.rows.length ? (
        <section class="job-grid" aria-label="求人一覧">
          {props.rows.map((row) => (
            <JobCard row={row} />
          ))}
        </section>
      ) : (
        <section class="empty-wall">
          <i></i>
          <i></i>
          <p>条件を減らすか、公開中の募集要項を最初の札にしてください。</p>
        </section>
      )}
    </main>
    <script src="/directory.js" type="module"></script>
  </Layout>
);
const Detail = (props: { row: JobRow }) => {
  const input = rowToInput(props.row);
  return (
    <Layout
      description={`${input.organizationName}「${input.roleTitle}」の求人札。締切${input.deadline}。`}
      path={`/jobs/${props.row.slug}`}
      title={`${input.roleTitle}｜${input.organizationName}｜館しごと`}
    >
      <main
        class="detail-page"
        data-job-id={props.row.id}
        data-job-root
        data-slug={props.row.slug}
        id="main"
      >
        <header class="detail-hero">
          <div class="detail-label" aria-hidden="true">
            <span>{museumLabels[input.museumType]}</span>
            <b>{input.prefecture}</b>
            <time>{input.deadline}</time>
          </div>
          <div>
            <p class="eyebrow">{input.organizationName}</p>
            <h1>{input.roleTitle}</h1>
            <p>{input.summary}</p>
            <div class="tag-row">
              {input.specialties.map((value) => (
                <span>{specialtyLabels[value]}</span>
              ))}
            </div>
          </div>
        </header>
        <div class="detail-grid">
          <section class="job-facts">
            <h2>募集の見取り図</h2>
            <dl>
              <div>
                <dt>地域</dt>
                <dd>
                  {regionLabels[input.region]}・{input.prefecture}
                </dd>
              </div>
              <div>
                <dt>館種</dt>
                <dd>{museumLabels[input.museumType]}</dd>
              </div>
              <div>
                <dt>雇用</dt>
                <dd>{employmentLabels[input.employment]}</dd>
              </div>
              <div>
                <dt>資格</dt>
                <dd>{qualificationLabels[input.qualification]}</dd>
              </div>
              <div>
                <dt>応募方法</dt>
                <dd>{applicationLabels[input.applicationMethod]}</dd>
              </div>
              <div class="deadline-fact">
                <dt>締切</dt>
                <dd>
                  <time datetime={input.deadline}>{input.deadline}</time>
                </dd>
              </div>
            </dl>
          </section>
          <aside class="source-panel">
            <div class="source-door" aria-hidden="true">
              <i></i>
              <span>募集要項</span>
            </div>
            <h2>正本で最終確認</h2>
            <p>応募資格、給与、提出物、必着時刻、採用日は元の募集要項を確認してください。</p>
            <a
              class="primary-button"
              data-source
              href={input.sourceUrl}
              rel="noopener noreferrer"
              target="_blank"
            >
              元の募集要項を開く <span aria-hidden="true">↗</span>
            </a>
          </aside>
        </div>
        <details class="report-box">
          <summary>終了・誤掲載を報告</summary>
          <form data-report-form>
            <label>
              <span>理由</span>
              <select name="reason">
                <option value="closed">募集終了</option>
                <option value="impersonation">なりすまし・誤掲載</option>
                <option value="harmful">危険な内容</option>
                <option value="other">その他</option>
              </select>
            </label>
            <button class="quiet-button" type="submit">
              報告する
            </button>
            <p data-report-state aria-live="polite"></p>
          </form>
        </details>
      </main>
      <script src="/job.js" type="module"></script>
    </Layout>
  );
};
const EditPage = (props: { slug: string }) => (
  <Layout
    description="求人札の内容、締切、公開状態を編集する。"
    noindex
    path={`/edit/${props.slug}`}
    title="求人札を編集｜館しごと"
  >
    <main class="edit-page" data-editor-root data-slug={props.slug} id="main">
      <header class="page-intro">
        <div class="page-symbol edit" aria-hidden="true">
          <i></i>
          <i></i>
          <i></i>
        </div>
        <div>
          <p class="eyebrow">LABEL DESK</p>
          <h1>求人札を整える</h1>
          <p>編集鍵で更新し、募集が終わったら一覧から閉じます。</p>
        </div>
      </header>
      <p class="editor-status" data-editor-status aria-live="polite">
        編集鍵を確認しています…
      </p>
      <section data-editor-content hidden>
        <JobForm editing />
        <div class="danger-zone">
          <button class="quiet-button" data-action="close" type="button">
            募集を終了する
          </button>
          <button class="danger-button" data-action="delete" type="button">
            求人札を削除する
          </button>
        </div>
      </section>
    </main>
    <script src="/edit.js" type="module"></script>
  </Layout>
);
const Guide = () => (
  <Layout
    description="館しごとの求人札の探し方、載せ方、元の募集要項の確認方法。"
    path="/guide"
    title="使い方｜館しごと"
  >
    <main class="prose-page" id="main">
      <header class="page-intro">
        <div class="page-symbol guide" aria-hidden="true">
          <i></i>
          <i></i>
          <i></i>
        </div>
        <div>
          <p class="eyebrow">HOW TO READ LABELS</p>
          <h1>札で比べ、正本で決める</h1>
          <p>比較と応募を分けることで、短くても間違いにくい求人導線にします。</p>
        </div>
      </header>
      <div class="step-wall">
        <section>
          <b>1</b>
          <h2>条件を絞る</h2>
          <p>地域、館種、雇用、資格、締切で候補を減らします。</p>
        </section>
        <section>
          <b>2</b>
          <h2>専門を見比べる</h2>
          <p>展示、調査、保存、教育普及など主な仕事を確かめます。</p>
        </section>
        <section>
          <b>3</b>
          <h2>正本を読む</h2>
          <p>給与、提出物、応募資格、必着時刻は元の募集要項で確認します。</p>
        </section>
      </div>
    </main>
  </Layout>
);
const Privacy = () => (
  <Layout
    description="館しごとが保存する公開求人条件、編集鍵、報告、保持期限。"
    path="/privacy"
    title="安全と保存｜館しごと"
  >
    <main class="prose-page" id="main">
      <header class="page-intro">
        <div class="page-symbol privacy" aria-hidden="true">
          <i></i>
          <i></i>
          <i></i>
        </div>
        <div>
          <p class="eyebrow">SAFETY & STORAGE</p>
          <h1>応募者情報を預からない</h1>
          <p>公開比較に必要な求人条件だけを保存し、応募は元の募集要項へ分けます。</p>
        </div>
      </header>
      <div class="privacy-grid">
        <section>
          <h2>保存するもの</h2>
          <p>
            施設名、職名、要約、地域、館種、雇用、資格、専門、応募方法、締切、元URL、公開状態を保存します。
          </p>
        </section>
        <section>
          <h2>保存しないもの</h2>
          <p>氏名、履歴書、メール、電話、住所、応募文、画像、チャット、決済を受け取りません。</p>
        </section>
        <section>
          <h2>期限と報告</h2>
          <p>
            期限切れ・終了・非表示の求人は30日後、匿名イベントは45日後に削除します。独立3件の報告で非表示になります。
          </p>
        </section>
      </div>
    </main>
  </Layout>
);

app.use(
  "*",
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      baseUri: ["'none'"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      imgSrc: ["'self'", "data:"],
      objectSrc: ["'none'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      upgradeInsecureRequests: [],
    },
    crossOriginEmbedderPolicy: false,
    permissionsPolicy: { camera: [], geolocation: [], microphone: [], payment: [] },
    referrerPolicy: "no-referrer",
  }),
);
app.use("*", async (c, next) => {
  c.set("requestId", crypto.randomUUID());
  c.header("X-Request-Id", c.get("requestId"));
  c.header("Permissions-Policy", "camera=(), geolocation=(), microphone=(), payment=()");
  await next();
});
app.use("/api/*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
});
app.use(
  "*",
  jsxRenderer(({ children }) => html`${children}`),
);

app.get("/", (c) => c.render(<Home />));
app.get("/guide", (c) => c.render(<Guide />));
app.get("/privacy", (c) => c.render(<Privacy />));
app.get("/list", async (c) => {
  const filters = filtersFrom(new URL(c.req.url));
  const rows = (await listJobs(c.env.DB, filters)).results;
  c.header("Cache-Control", "no-store");
  return c.render(<Directory filters={filters} rows={rows} />);
});
app.get("/jobs/:slug", async (c) => {
  const slug = c.req.param("slug");
  const row = slugPattern.test(slug) ? await findJob(c.env.DB, slug, true) : null;
  if (!row) return c.notFound();
  c.header("Cache-Control", "no-store");
  return c.render(<Detail row={row} />);
});
app.get("/edit/:slug", (c) => {
  const slug = c.req.param("slug");
  if (!slugPattern.test(slug)) return c.notFound();
  c.header("Cache-Control", "no-store");
  c.header("X-Robots-Tag", "noindex, nofollow");
  return c.render(<EditPage slug={slug} />);
});
app.get("/sitemap.xml", async (c) => {
  const rows = await c.env.DB.prepare(
    "SELECT slug FROM jobs WHERE status = 'active' AND deadline >= ? ORDER BY updated_at DESC LIMIT 500",
  )
    .bind(day())
    .all<{ slug: string }>();
  const paths = [
    "/",
    "/list",
    "/guide",
    "/privacy",
    ...rows.results.map((row) => `/jobs/${row.slug}`),
  ];
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((path) => `  <url><loc>${canonicalOrigin}${path}</loc></url>`).join("\n")}\n</urlset>`;
  c.header("Cache-Control", "public, max-age=300");
  c.header("Content-Type", "application/xml; charset=UTF-8");
  return c.body(body);
});
app.get("/health", (c) => {
  c.header("Cache-Control", "no-store");
  return c.json({
    ok: true,
    reporting: Boolean(c.env.REPORT_HASH_KEY?.length && c.env.REPORT_HASH_KEY.length >= 32),
  });
});
app.post("/api/jobs", async (c) => {
  if (!validBoundary(c.req.raw, 8192)) return c.json({ error: "invalid_request" }, 400);
  const sessionId = sessionFrom(c.req.raw);
  if (!sessionId) return c.json({ error: "invalid_request" }, 400);
  try {
    const input = await parseJson(c.req.raw, 8192);
    if (!validJobInput(input)) return c.json({ error: "invalid_job" }, 400);
    const createdToday = await c.env.DB.prepare(
      "SELECT COUNT(*) AS count FROM product_events WHERE name = 'job_created' AND session_id = ? AND day = ?",
    )
      .bind(sessionId, day())
      .first<{ count: number }>();
    if ((createdToday?.count ?? 0) >= 3) return c.json({ error: "daily_limit" }, 429);
    const sourceUrl = normalizeUrl(input.sourceUrl);
    const sourceHash = await sha256(sourceUrl);
    const duplicate = await c.env.DB.prepare(
      "SELECT slug FROM jobs WHERE source_url_hash = ? LIMIT 1",
    )
      .bind(sourceHash)
      .first<{ slug: string }>();
    if (duplicate) return c.json({ error: "duplicate_source", slug: duplicate.slug }, 409);
    const id = crypto.randomUUID();
    const slug = randomBase64Url(9);
    const capability = randomBase64Url(32);
    const timestamp = nowSeconds();
    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO jobs
           (id, slug, capability_hash, organization_name, role_title, summary, region, prefecture,
            museum_type, employment, qualification, specialties, application_method, source_url,
            source_url_hash, deadline, status, report_count, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, ?, ?)`,
      ).bind(
        id,
        slug,
        await sha256(capability),
        input.organizationName,
        input.roleTitle,
        input.summary,
        input.region,
        input.prefecture,
        input.museumType,
        input.employment,
        input.qualification,
        JSON.stringify(input.specialties),
        input.applicationMethod,
        sourceUrl,
        sourceHash,
        input.deadline,
        timestamp,
        timestamp,
      ),
      c.env.DB.prepare(
        `INSERT INTO product_events (name, session_id, job_id, day, created_at, is_qa)
           VALUES ('job_created', ?, ?, ?, ?, ?)`,
      ).bind(sessionId, id, day(), timestamp, qaFrom(c.req.raw)),
    ]);
    const origin = new URL(c.req.url).origin;
    c.header("Cache-Control", "no-store");
    return c.json(
      {
        editUrl: `${origin}/edit/${slug}#${capability}`,
        jobId: id,
        publicUrl: `${origin}/jobs/${slug}`,
        slug,
      },
      201,
    );
  } catch {
    return c.json({ error: "invalid_request" }, 400);
  }
});
app.get("/api/jobs/:slug", async (c) => {
  const slug = c.req.param("slug");
  const row = slugPattern.test(slug) ? await authorizedJob(c.req.raw, c.env.DB, slug) : null;
  if (!row) return c.json({ error: "not_found" }, 404);
  c.header("Cache-Control", "no-store");
  return c.json({ job: rowToInput(row), status: row.status, updatedAt: row.updated_at });
});
app.put("/api/jobs/:slug", async (c) => {
  if (!validBoundary(c.req.raw, 8192)) return c.json({ error: "invalid_request" }, 400);
  const sessionId = sessionFrom(c.req.raw);
  const slug = c.req.param("slug");
  const row =
    sessionId && slugPattern.test(slug) ? await authorizedJob(c.req.raw, c.env.DB, slug) : null;
  if (!row) return c.json({ error: "not_found" }, 404);
  try {
    const input = await parseJson(c.req.raw, 8192);
    if (!validJobInput(input)) return c.json({ error: "invalid_job" }, 400);
    const sourceUrl = normalizeUrl(input.sourceUrl);
    const sourceHash = await sha256(sourceUrl);
    const duplicate = await c.env.DB.prepare(
      "SELECT id FROM jobs WHERE source_url_hash = ? AND id <> ? LIMIT 1",
    )
      .bind(sourceHash, row.id)
      .first();
    if (duplicate) return c.json({ error: "duplicate_source" }, 409);
    const timestamp = nowSeconds();
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE jobs SET organization_name = ?, role_title = ?, summary = ?, region = ?,
           prefecture = ?, museum_type = ?, employment = ?, qualification = ?, specialties = ?,
           application_method = ?, source_url = ?, source_url_hash = ?, deadline = ?,
           status = 'active', report_count = 0, updated_at = ? WHERE id = ?`,
      ).bind(
        input.organizationName,
        input.roleTitle,
        input.summary,
        input.region,
        input.prefecture,
        input.museumType,
        input.employment,
        input.qualification,
        JSON.stringify(input.specialties),
        input.applicationMethod,
        sourceUrl,
        sourceHash,
        input.deadline,
        timestamp,
        row.id,
      ),
      c.env.DB.prepare("DELETE FROM job_reports WHERE job_id = ?").bind(row.id),
      c.env.DB.prepare(
        `INSERT INTO product_events (name, session_id, job_id, day, created_at, is_qa)
           VALUES ('job_updated', ?, ?, ?, ?, ?)`,
      ).bind(sessionId, row.id, day(), timestamp, qaFrom(c.req.raw)),
    ]);
    return c.json({ ok: true });
  } catch {
    return c.json({ error: "invalid_request" }, 400);
  }
});
app.post("/api/jobs/:slug/close", async (c) => {
  if (!validBoundary(c.req.raw, 128)) return c.json({ error: "invalid_request" }, 400);
  const sessionId = sessionFrom(c.req.raw);
  const slug = c.req.param("slug");
  const row =
    sessionId && slugPattern.test(slug) ? await authorizedJob(c.req.raw, c.env.DB, slug) : null;
  if (!row) return c.json({ error: "not_found" }, 404);
  const timestamp = nowSeconds();
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE jobs SET status = 'closed', updated_at = ? WHERE id = ?").bind(
      timestamp,
      row.id,
    ),
    c.env.DB.prepare(
      `INSERT INTO product_events (name, session_id, job_id, day, created_at, is_qa)
         VALUES ('job_closed', ?, ?, ?, ?, ?)`,
    ).bind(sessionId, row.id, day(), timestamp, qaFrom(c.req.raw)),
  ]);
  return c.json({ ok: true });
});
app.delete("/api/jobs/:slug", async (c) => {
  const sessionId = sessionFrom(c.req.raw);
  const slug = c.req.param("slug");
  const row =
    sessionId && slugPattern.test(slug) ? await authorizedJob(c.req.raw, c.env.DB, slug) : null;
  if (!row) return c.json({ error: "not_found" }, 404);
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM jobs WHERE id = ?").bind(row.id),
    c.env.DB.prepare(
      `INSERT INTO product_events (name, session_id, job_id, day, created_at, is_qa)
         VALUES ('job_deleted', ?, ?, ?, ?, ?)`,
    ).bind(sessionId, row.id, day(), nowSeconds(), qaFrom(c.req.raw)),
  ]);
  return c.body(null, 204);
});
app.post("/api/jobs/:slug/report", async (c) => {
  if (!validBoundary(c.req.raw, 512)) return c.json({ error: "invalid_request" }, 400);
  const sessionId = sessionFrom(c.req.raw);
  const slug = c.req.param("slug");
  if (!sessionId || !slugPattern.test(slug)) return c.json({ error: "invalid_request" }, 400);
  const row = await findJob(c.env.DB, slug, true);
  if (!row) return c.json({ error: "not_found" }, 404);
  try {
    const input = await parseJson(c.req.raw, 512);
    if (
      !isExactObject(input, ["reason"]) ||
      !reportReasons.has(String((input as { reason?: unknown }).reason))
    ) {
      return c.json({ error: "invalid_report" }, 400);
    }
    const fingerprint = await reportFingerprint(
      c.req.raw,
      c.env.REPORT_HASH_KEY,
      row.id,
      sessionId,
    );
    if (!fingerprint) return c.json({ error: "reporting_unavailable" }, 503);
    const timestamp = nowSeconds();
    await c.env.DB.prepare(
      `INSERT OR IGNORE INTO job_reports
       (job_id, session_id, reporter_hash, reason, created_at, is_qa) VALUES (?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        row.id,
        sessionId,
        fingerprint,
        (input as { reason: string }).reason,
        timestamp,
        qaFrom(c.req.raw),
      )
      .run();
    const reports = await c.env.DB.prepare(
      "SELECT COUNT(DISTINCT session_id) AS count FROM job_reports WHERE job_id = ? AND is_qa = 0",
    )
      .bind(row.id)
      .first<{ count: number }>();
    const hidden = (reports?.count ?? 0) >= 3;
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE jobs SET report_count = ?, status = CASE WHEN ? THEN 'hidden' ELSE status END,
           updated_at = CASE WHEN ? THEN ? ELSE updated_at END WHERE id = ?`,
      ).bind(reports?.count ?? 0, hidden ? 1 : 0, hidden ? 1 : 0, timestamp, row.id),
      c.env.DB.prepare(
        `INSERT INTO product_events (name, session_id, job_id, day, created_at, is_qa)
           VALUES ('job_reported', ?, ?, ?, ?, ?)`,
      ).bind(sessionId, row.id, day(), timestamp, qaFrom(c.req.raw)),
    ]);
    return c.json({ hidden, ok: true }, 202);
  } catch {
    return c.json({ error: "invalid_request" }, 400);
  }
});
app.post("/api/events", async (c) => {
  if (!validBoundary(c.req.raw, 512)) return c.json({ error: "invalid_request" }, 400);
  const sessionId = sessionFrom(c.req.raw);
  if (!sessionId) return c.json({ error: "invalid_request" }, 400);
  try {
    const input = await parseJson(c.req.raw, 512);
    if (!isExactObject(input, ["jobId", "name"])) return c.json({ error: "invalid_event" }, 400);
    const { jobId, name } = input as { jobId: unknown; name: unknown };
    if (
      typeof name !== "string" ||
      !browserEventNames.has(name) ||
      typeof jobId !== "string" ||
      (jobId !== "" && !sessionPattern.test(jobId))
    ) {
      return c.json({ error: "invalid_event" }, 400);
    }
    await insertEvent(c.env.DB, name, sessionId, jobId, qaFrom(c.req.raw));
    return c.json({ ok: true }, 202);
  } catch {
    return c.json({ error: "invalid_request" }, 400);
  }
});
app.notFound((c) => {
  if (c.req.path.startsWith("/api/")) return c.json({ error: "not_found" }, 404);
  c.status(404);
  return c.render(
    <Layout
      description="指定された求人札は見つかりません。"
      noindex
      title="見つかりません｜館しごと"
    >
      <main class="not-found" id="main">
        <div class="empty-frame" aria-hidden="true">
          <i></i>
          <span>404</span>
        </div>
        <p class="eyebrow">NO LABEL HERE</p>
        <h1>その求人札は、展示を終えています</h1>
        <p>締切が過ぎたか、掲載者が募集を終了した可能性があります。</p>
        <a class="primary-button" href="/list">
          ほかの求人を探す
        </a>
      </main>
    </Layout>,
  );
});

const scheduled: ExportedHandlerScheduledHandler<Bindings> = async (_event, env) => {
  const now = nowSeconds();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM product_events WHERE created_at <= ?").bind(now - eventLifetime),
    env.DB.prepare(
      "UPDATE jobs SET status = 'closed', updated_at = ? WHERE status = 'active' AND deadline < ?",
    ).bind(now, day()),
    env.DB.prepare(
      "DELETE FROM jobs WHERE status IN ('closed', 'hidden') AND updated_at <= ?",
    ).bind(now - inactiveLifetime),
  ]);
};

export { app, eventNames, scheduled, validHttpsUrl, validJobInput };
export default { fetch: app.fetch, scheduled } satisfies ExportedHandler<Bindings>;
