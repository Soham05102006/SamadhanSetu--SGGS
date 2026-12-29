import { getDb } from "@/lib/db";
import { getCachedSWR, invalidateCache } from "@/lib/server-cache";
import {
  ANNOUNCEMENT_CATEGORIES,
  isAnnouncementActive,
  SAMPLE_MUNICIPAL_ANNOUNCEMENTS,
  sortAnnouncementsByDate,
  type AnnouncementCategory,
  type AnnouncementPriority,
  type MunicipalAnnouncement,
} from "@/lib/announcements";
import type { SessionContext } from "@/lib/types";

interface AnnouncementRow {
  id: string;
  title_en: string;
  title_hi: string;
  title_mr: string;
  description_en: string;
  description_hi: string;
  description_mr: string;
  category: string;
  published_at: string;
  expires_at: string | null;
  priority: string;
  source_url: string | null;
  affected_areas?: string | null;
  additional_info?: string | null;
  attachment_url?: string | null;
  is_active: boolean | number;
  is_sample: boolean | number;
  created_by: string | null;
  updated_at: string;
}

export interface AnnouncementMutationInput {
  id?: string;
  titleEn: string;
  titleHi?: string;
  titleMr?: string;
  descriptionEn: string;
  descriptionHi?: string;
  descriptionMr?: string;
  category: AnnouncementCategory;
  publishedAt?: string;
  expiresAt?: string | null;
  priority?: AnnouncementPriority;
  sourceUrl?: string | null;
  affectedAreas?: string | null;
  additionalInfo?: string | null;
  attachmentUrl?: string | null;
  isActive?: boolean;
  isSample?: boolean;
}

const globalForAnnouncements = globalThis as typeof globalThis & {
  __samadhanAnnouncementsTableReady?: boolean;
  __samadhanAnnouncementsInitPromise?: Promise<void>;
};

function rowToAnnouncement(row: AnnouncementRow): MunicipalAnnouncement {
  const category = ANNOUNCEMENT_CATEGORIES.includes(row.category as AnnouncementCategory)
    ? (row.category as AnnouncementCategory)
    : "PUBLIC_ANNOUNCEMENTS";

  const priority: AnnouncementPriority =
    row.priority === "urgent"
      ? "urgent"
      : row.priority === "important"
        ? "important"
        : "normal";

  return {
    id: row.id,
    title: {
      en: row.title_en,
      hi: row.title_hi || row.title_en,
      mr: row.title_mr || row.title_en,
    },
    description: {
      en: row.description_en,
      hi: row.description_hi || row.description_en,
      mr: row.description_mr || row.description_en,
    },
    category,
    publishedAt: row.published_at,
    expiresAt: row.expires_at || null,
    priority,
    sourceUrl: row.source_url || null,
    affectedAreas: row.affected_areas || null,
    additionalInfo: row.additional_info || null,
    attachmentUrl: row.attachment_url || null,
    isActive: Boolean(row.is_active),
    isSample: Boolean(row.is_sample),
  };
}

async function autoTranslateAnnouncement(
  titleEn: string,
  descriptionEn: string
): Promise<{
  titleHi: string;
  titleMr: string;
  descriptionHi: string;
  descriptionMr: string;
} | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const prompt = [
      "Translate this Nanded Municipal Corporation public notice from English into formal, natural Hindi and Marathi.",
      "Respond ONLY with valid JSON containing keys: titleHi, titleMr, descriptionHi, descriptionMr.",
      JSON.stringify({ titleEn, descriptionEn }),
    ].join("\n");

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return null;
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const titleHi = typeof parsed.titleHi === "string" ? parsed.titleHi.trim() : "";
    const titleMr = typeof parsed.titleMr === "string" ? parsed.titleMr.trim() : "";
    const descriptionHi =
      typeof parsed.descriptionHi === "string" ? parsed.descriptionHi.trim() : "";
    const descriptionMr =
      typeof parsed.descriptionMr === "string" ? parsed.descriptionMr.trim() : "";
    if (!titleHi || !titleMr || !descriptionHi || !descriptionMr) return null;
    return { titleHi, titleMr, descriptionHi, descriptionMr };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function ensureAnnouncementsTable(): Promise<void> {
  if (globalForAnnouncements.__samadhanAnnouncementsTableReady) return;
  if (!globalForAnnouncements.__samadhanAnnouncementsInitPromise) {
    globalForAnnouncements.__samadhanAnnouncementsInitPromise = (async () => {
      const db = await getDb();
      await db.exec(`
        CREATE TABLE IF NOT EXISTS municipal_announcements (
          id TEXT PRIMARY KEY,
          title_en TEXT NOT NULL,
          title_hi TEXT NOT NULL,
          title_mr TEXT NOT NULL,
          description_en TEXT NOT NULL,
          description_hi TEXT NOT NULL,
          description_mr TEXT NOT NULL,
          category TEXT NOT NULL,
          published_at TEXT NOT NULL,
          expires_at TEXT,
          priority TEXT NOT NULL DEFAULT 'normal',
          source_url TEXT,
          affected_areas TEXT,
          additional_info TEXT,
          attachment_url TEXT,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          is_sample BOOLEAN NOT NULL DEFAULT FALSE,
          created_by TEXT,
          updated_at TEXT NOT NULL
        );
        ALTER TABLE municipal_announcements ADD COLUMN IF NOT EXISTS affected_areas TEXT;
        ALTER TABLE municipal_announcements ADD COLUMN IF NOT EXISTS additional_info TEXT;
        ALTER TABLE municipal_announcements ADD COLUMN IF NOT EXISTS attachment_url TEXT;
      `);

      const countRow = await db.get<{ cnt: number }>(
        "SELECT COUNT(*) as cnt FROM municipal_announcements"
      );
      if ((countRow?.cnt ?? 0) === 0) {
        const now = new Date().toISOString();
        for (const item of SAMPLE_MUNICIPAL_ANNOUNCEMENTS) {
          const titleObj =
            typeof item.title === "string"
              ? { en: item.title, hi: item.title, mr: item.title }
              : item.title;
          const descObj =
            typeof item.description === "string"
              ? { en: item.description, hi: item.description, mr: item.description }
              : item.description;

          await db.run(
            `INSERT INTO municipal_announcements (
              id, title_en, title_hi, title_mr,
              description_en, description_hi, description_mr,
              category, published_at, expires_at, priority,
              source_url, is_active, is_sample, created_by, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (id) DO NOTHING`,
            item.id,
            titleObj.en,
            titleObj.hi,
            titleObj.mr,
            descObj.en,
            descObj.hi,
            descObj.mr,
            item.category,
            item.publishedAt,
            item.expiresAt ?? null,
            item.priority,
            item.sourceUrl ?? null,
            item.isActive,
            Boolean(item.isSample),
            "SYSTEM_SEED",
            now
          );
        }
      }
      globalForAnnouncements.__samadhanAnnouncementsTableReady = true;
    })().catch((err) => {
      globalForAnnouncements.__samadhanAnnouncementsInitPromise = undefined;
      throw err;
    });
  }
  await globalForAnnouncements.__samadhanAnnouncementsInitPromise;
}

function assertAdmin(session: SessionContext): { ok: true } | { ok: false; error: string; httpStatus: number } {
  if (!session.isAuthenticated || !session.userId) {
    return { ok: false, error: "Authentication required.", httpStatus: 401 };
  }
  if (session.role !== "ADMIN") {
    return { ok: false, error: "Only ADMIN users can manage municipal updates.", httpStatus: 403 };
  }
  return { ok: true };
}

/**
 * Public landing page reader: returns active, non-expired announcements sorted newest-first.
 * Falls back gracefully to SAMPLE_MUNICIPAL_ANNOUNCEMENTS if DB is not configured.
 */
export async function listPublicAnnouncements(): Promise<MunicipalAnnouncement[]> {
  return getCachedSWR("meta:public_announcements", 120_000, 600_000, async () => {
    try {
      await ensureAnnouncementsTable();
      const db = await getDb();
      const rows = await db.all<AnnouncementRow>(
        "SELECT * FROM municipal_announcements WHERE is_active = TRUE ORDER BY published_at DESC"
      );

      // Backfill Hindi/Marathi translations for any admin-posted notice where they match English
      for (const row of rows) {
        const needsTranslation =
          !row.is_sample &&
          (row.title_hi === row.title_en ||
            row.title_mr === row.title_en ||
            row.description_hi === row.description_en ||
            row.description_mr === row.description_en);
        if (needsTranslation) {
          const translated = await autoTranslateAnnouncement(row.title_en, row.description_en);
          if (translated) {
            if (row.title_hi === row.title_en) row.title_hi = translated.titleHi;
            if (row.title_mr === row.title_en) row.title_mr = translated.titleMr;
            if (row.description_hi === row.description_en) {
              row.description_hi = translated.descriptionHi;
            }
            if (row.description_mr === row.description_en) {
              row.description_mr = translated.descriptionMr;
            }
            await db
              .run(
                `UPDATE municipal_announcements
                 SET title_hi = ?, title_mr = ?, description_hi = ?, description_mr = ?
                 WHERE id = ?`,
                row.title_hi,
                row.title_mr,
                row.description_hi,
                row.description_mr,
                row.id
              )
              .catch(() => {});
          }
        }
      }

      const mapped = rows.map(rowToAnnouncement);
      const now = new Date();
      return sortAnnouncementsByDate(mapped.filter((item) => isAnnouncementActive(item, now)));
    } catch {
      const now = new Date();
      return sortAnnouncementsByDate(
        SAMPLE_MUNICIPAL_ANNOUNCEMENTS.filter((item) => isAnnouncementActive(item, now))
      );
    }
  });
}

export async function listAdminAnnouncements(session: SessionContext) {
  const auth = assertAdmin(session);
  if (!auth.ok) return auth;

  await ensureAnnouncementsTable();
  const db = await getDb();
  const rows = await db.all<AnnouncementRow>(
    "SELECT * FROM municipal_announcements ORDER BY published_at DESC, updated_at DESC"
  );
  return {
    ok: true as const,
    announcements: sortAnnouncementsByDate(rows.map(rowToAnnouncement)),
  };
}

export async function createAnnouncement(
  session: SessionContext,
  input: AnnouncementMutationInput
) {
  const auth = assertAdmin(session);
  if (!auth.ok) return auth;

  const titleEn = (input.titleEn ?? "").trim();
  const descriptionEn = (input.descriptionEn ?? "").trim();
  if (!titleEn || !descriptionEn) {
    return {
      ok: false as const,
      error: "English title and description are required.",
      httpStatus: 400,
    };
  }
  if (!ANNOUNCEMENT_CATEGORIES.includes(input.category)) {
    return { ok: false as const, error: "Invalid announcement category.", httpStatus: 400 };
  }

  await ensureAnnouncementsTable();
  const db = await getDb();
  const now = new Date().toISOString();
  const id =
    (input.id ?? "").trim() ||
    `NMC-${new Date().getUTCFullYear()}-${Date.now().toString().slice(-6)}`;
  const publishedAt = (input.publishedAt ?? "").trim() || now;
  const expiresAt = (input.expiresAt ?? "").trim() || null;
  const priority: AnnouncementPriority =
    input.priority === "urgent"
      ? "urgent"
      : input.priority === "important"
        ? "important"
        : "normal";
  const sourceUrl = (input.sourceUrl ?? "").trim() || null;
  const affectedAreas = (input.affectedAreas ?? "").trim() || null;
  const additionalInfo = (input.additionalInfo ?? "").trim() || null;
  const attachmentUrl = (input.attachmentUrl ?? "").trim() || null;
  const isActive = input.isActive !== undefined ? Boolean(input.isActive) : true;
  const isSample = input.isSample !== undefined ? Boolean(input.isSample) : false;

  let titleHi = (input.titleHi ?? "").trim();
  let titleMr = (input.titleMr ?? "").trim();
  let descriptionHi = (input.descriptionHi ?? "").trim();
  let descriptionMr = (input.descriptionMr ?? "").trim();

  if (!titleHi || !titleMr || !descriptionHi || !descriptionMr) {
    const translated = await autoTranslateAnnouncement(titleEn, descriptionEn);
    if (translated) {
      if (!titleHi) titleHi = translated.titleHi;
      if (!titleMr) titleMr = translated.titleMr;
      if (!descriptionHi) descriptionHi = translated.descriptionHi;
      if (!descriptionMr) descriptionMr = translated.descriptionMr;
    }
  }

  await db.run(
    `INSERT INTO municipal_announcements (
      id, title_en, title_hi, title_mr,
      description_en, description_hi, description_mr,
      category, published_at, expires_at, priority,
      source_url, affected_areas, additional_info, attachment_url,
      is_active, is_sample, created_by, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    titleEn,
    titleHi || titleEn,
    titleMr || titleEn,
    descriptionEn,
    descriptionHi || descriptionEn,
    descriptionMr || descriptionEn,
    input.category,
    publishedAt,
    expiresAt,
    priority,
    sourceUrl,
    affectedAreas,
    additionalInfo,
    attachmentUrl,
    isActive,
    isSample,
    session.userId,
    now
  );

  const created = await db.get<AnnouncementRow>(
    "SELECT * FROM municipal_announcements WHERE id = ?",
    id
  );
  invalidateCache(["meta:public_announcements"]);

  return {
    ok: true as const,
    announcement: created ? rowToAnnouncement(created) : null,
  };
}

export async function updateAnnouncement(
  session: SessionContext,
  input: Partial<AnnouncementMutationInput> & { id: string }
) {
  const auth = assertAdmin(session);
  if (!auth.ok) return auth;

  const id = (input.id ?? "").trim();
  if (!id) {
    return { ok: false as const, error: "Announcement id is required.", httpStatus: 400 };
  }

  await ensureAnnouncementsTable();
  const db = await getDb();
  const existing = await db.get<AnnouncementRow>(
    "SELECT * FROM municipal_announcements WHERE id = ?",
    id
  );
  if (!existing) {
    return { ok: false as const, error: "Announcement not found.", httpStatus: 404 };
  }

  const titleEn = input.titleEn !== undefined ? input.titleEn.trim() : existing.title_en;
  const descriptionEn =
    input.descriptionEn !== undefined ? input.descriptionEn.trim() : existing.description_en;

  if (!titleEn || !descriptionEn) {
    return {
      ok: false as const,
      error: "English title and description cannot be empty.",
      httpStatus: 400,
    };
  }

  const category =
    input.category && ANNOUNCEMENT_CATEGORIES.includes(input.category)
      ? input.category
      : existing.category;

  let titleHi =
    input.titleHi !== undefined ? input.titleHi.trim() : existing.title_hi;
  let titleMr =
    input.titleMr !== undefined ? input.titleMr.trim() : existing.title_mr;
  let descriptionHi =
    input.descriptionHi !== undefined
      ? input.descriptionHi.trim()
      : existing.description_hi;
  let descriptionMr =
    input.descriptionMr !== undefined
      ? input.descriptionMr.trim()
      : existing.description_mr;

  const englishChanged =
    (input.titleEn !== undefined && titleEn !== existing.title_en) ||
    (input.descriptionEn !== undefined && descriptionEn !== existing.description_en);

  if (
    englishChanged ||
    !titleHi ||
    !titleMr ||
    !descriptionHi ||
    !descriptionMr ||
    titleHi === existing.title_en ||
    titleMr === existing.title_en
  ) {
    const translated = await autoTranslateAnnouncement(titleEn, descriptionEn);
    if (translated) {
      if (!input.titleHi?.trim() && (!titleHi || titleHi === existing.title_en || englishChanged)) {
        titleHi = translated.titleHi;
      }
      if (!input.titleMr?.trim() && (!titleMr || titleMr === existing.title_en || englishChanged)) {
        titleMr = translated.titleMr;
      }
      if (
        !input.descriptionHi?.trim() &&
        (!descriptionHi || descriptionHi === existing.description_en || englishChanged)
      ) {
        descriptionHi = translated.descriptionHi;
      }
      if (
        !input.descriptionMr?.trim() &&
        (!descriptionMr || descriptionMr === existing.description_en || englishChanged)
      ) {
        descriptionMr = translated.descriptionMr;
      }
    }
  }

  titleHi = titleHi || titleEn;
  titleMr = titleMr || titleEn;
  descriptionHi = descriptionHi || descriptionEn;
  descriptionMr = descriptionMr || descriptionEn;

  const publishedAt =
    input.publishedAt !== undefined
      ? input.publishedAt.trim() || existing.published_at
      : existing.published_at;
  const expiresAt =
    input.expiresAt !== undefined
      ? (input.expiresAt ?? "").trim() || null
      : existing.expires_at;
  const priority: AnnouncementPriority =
    input.priority !== undefined
      ? input.priority === "urgent"
        ? "urgent"
        : input.priority === "important"
          ? "important"
          : "normal"
      : existing.priority === "urgent"
        ? "urgent"
        : existing.priority === "important"
          ? "important"
          : "normal";
  const sourceUrl =
    input.sourceUrl !== undefined
      ? (input.sourceUrl ?? "").trim() || null
      : existing.source_url;
  const affectedAreas =
    input.affectedAreas !== undefined
      ? (input.affectedAreas ?? "").trim() || null
      : existing.affected_areas ?? null;
  const additionalInfo =
    input.additionalInfo !== undefined
      ? (input.additionalInfo ?? "").trim() || null
      : existing.additional_info ?? null;
  const attachmentUrl =
    input.attachmentUrl !== undefined
      ? (input.attachmentUrl ?? "").trim() || null
      : existing.attachment_url ?? null;
  const isActive =
    input.isActive !== undefined ? Boolean(input.isActive) : Boolean(existing.is_active);
  const isSample =
    input.isSample !== undefined ? Boolean(input.isSample) : Boolean(existing.is_sample);

  const now = new Date().toISOString();

  await db.run(
    `UPDATE municipal_announcements SET
      title_en = ?, title_hi = ?, title_mr = ?,
      description_en = ?, description_hi = ?, description_mr = ?,
      category = ?, published_at = ?, expires_at = ?, priority = ?,
      source_url = ?, affected_areas = ?, additional_info = ?, attachment_url = ?,
      is_active = ?, is_sample = ?, updated_at = ?
     WHERE id = ?`,
    titleEn,
    titleHi,
    titleMr,
    descriptionEn,
    descriptionHi,
    descriptionMr,
    category,
    publishedAt,
    expiresAt,
    priority,
    sourceUrl,
    affectedAreas,
    additionalInfo,
    attachmentUrl,
    isActive,
    isSample,
    now,
    id
  );

  const updated = await db.get<AnnouncementRow>(
    "SELECT * FROM municipal_announcements WHERE id = ?",
    id
  );
  invalidateCache(["meta:public_announcements"]);

  return {
    ok: true as const,
    announcement: updated ? rowToAnnouncement(updated) : null,
  };
}

export async function deleteAnnouncement(session: SessionContext, id: string) {
  const auth = assertAdmin(session);
  if (!auth.ok) return auth;

  const cleanId = id.trim();
  if (!cleanId) {
    return { ok: false as const, error: "Announcement id is required.", httpStatus: 400 };
  }

  await ensureAnnouncementsTable();
  const db = await getDb();
  const res = await db.run("DELETE FROM municipal_announcements WHERE id = ?", cleanId);
  if (res.changes === 0) {
    return { ok: false as const, error: "Announcement not found.", httpStatus: 404 };
  }
  invalidateCache(["meta:public_announcements"]);
  return { ok: true as const, deletedId: cleanId };
}
