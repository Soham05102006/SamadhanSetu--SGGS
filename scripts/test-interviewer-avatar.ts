import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { Pool } from "pg";
import type { DbClient } from "../src/lib/db";
import {
  AVATAR_REQUIRED_MESSAGE,
  getInterviewerAvatarConfig,
  getInterviewerAvatarStatus,
  readInterviewerAvatarFile,
  saveInterviewerAvatar,
  validateAvatarBuffer,
} from "../src/lib/interviewer/avatar-config";
import type { SessionContext } from "../src/lib/types";

function loadEnvLocal(): string | undefined {
  const p = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(p)) return process.env.DATABASE_URL;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*DATABASE_URL\s*=\s*"?([^"\r\n]+)"?\s*$/);
    if (m) return m[1];
  }
  return process.env.DATABASE_URL;
}

function makeValidPngBuffer(width = 256, height = 256): Buffer {
  const buf = Buffer.alloc(300, 0);
  // PNG signature
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  // IHDR chunk
  buf.writeUInt32BE(13, 8);
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  buf[24] = 8; // bit depth
  buf[25] = 6; // RGBA
  return buf;
}

function toPgSql(sql: string): string {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

function wrapPgExecutor(exec: pg.PoolClient): DbClient {
  const makePrepared = (sql: string) => {
    const pgSql = toPgSql(sql);
    return {
      get: async <T = Record<string, unknown>>(...params: unknown[]) => {
        const res = await exec.query(pgSql, params);
        return (res.rows[0] as T | undefined) ?? undefined;
      },
      all: async <T = Record<string, unknown>>(...params: unknown[]) => {
        const res = await exec.query(pgSql, params);
        return res.rows as T[];
      },
      run: async (...params: unknown[]) => {
        const res = await exec.query(pgSql, params);
        return { changes: res.rowCount ?? 0, lastInsertRowid: 0 };
      },
    };
  };
  return {
    prepare: makePrepared,
    query: async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
      const res = await exec.query(toPgSql(sql), params);
      return { rows: res.rows as T[], rowCount: res.rowCount ?? 0 };
    },
    exec: async (sql: string) => {
      await exec.query(sql);
    },
    get: async <T = Record<string, unknown>>(sql: string, ...params: unknown[]) =>
      makePrepared(sql).get<T>(...params),
    all: async <T = Record<string, unknown>>(sql: string, ...params: unknown[]) =>
      makePrepared(sql).all<T>(...params),
    run: async (sql: string, ...params: unknown[]) => makePrepared(sql).run(...params),
    transaction: async <T>(fn: (tx: DbClient) => Promise<T>) => fn(wrapPgExecutor(exec)),
  };
}

const adminSession: SessionContext = {
  isAuthenticated: true,
  userId: "USR-ADMIN-01",
  role: "ADMIN",
  actorName: "Super Admin",
  mfaVerified: true,
};

const citizenSession: SessionContext = {
  isAuthenticated: true,
  userId: "USR-CITIZEN-01",
  role: "CITIZEN",
  actorName: "Citizen One",
  mfaVerified: false,
};

async function main() {
  const dbUrl = loadEnvLocal();
  assert.ok(dbUrl, "DATABASE_URL required");
  const pool = new Pool({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
  const schemaName = `hf_avatar_test_${Date.now()}`;
  const client = await pool.connect();

  try {
    await client.query(`CREATE SCHEMA "${schemaName}"`);
    await client.query("BEGIN");
    await client.query(`SET LOCAL search_path TO "${schemaName}"`);
    await client.query(`
      CREATE TABLE system_settings (
        setting_key TEXT PRIMARY KEY,
        setting_value TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        updated_by TEXT,
        updated_at TEXT NOT NULL
      );
    `);

    const db = wrapPgExecutor(client);

    // 1. No avatar uploaded -> interviewer disabled & explicit message
    const missingStatus = await getInterviewerAvatarStatus(db);
    assert.equal(missingStatus.configured, false);
    assert.equal(missingStatus.valid, false);
    assert.equal(missingStatus.error, AVATAR_REQUIRED_MESSAGE);

    // 2. Invalid image rejected (bad signature & too small dimensions)
    const badText = Buffer.from("not an image at all".repeat(20));
    const badCheck = validateAvatarBuffer(badText, "image/png");
    assert.equal(badCheck.ok, false);
    const tinyPng = makeValidPngBuffer(64, 64);
    const tinyCheck = validateAvatarBuffer(tinyPng, "image/png");
    assert.equal(tinyCheck.ok, false);

    // 10. Unauthorized user (CITIZEN) cannot upload/replace avatar
    const unauthUpload = await saveInterviewerAvatar(
      citizenSession,
      { buffer: makeValidPngBuffer(256, 256), mimeType: "image/png", originalName: "girl.png" },
      db
    );
    assert.equal(unauthUpload.ok, false);
    assert.equal(unauthUpload.httpStatus, 403);

    // 3 & 4 & 5. Valid PNG upload persists & survives reload (citizen reads same avatar)
    const png1 = makeValidPngBuffer(320, 320);
    const up1 = await saveInterviewerAvatar(
      adminSession,
      { buffer: png1, mimeType: "image/png", originalName: "female-avatar.png" },
      db
    );
    assert.equal(up1.ok, true);
    if (up1.ok) {
      assert.equal(up1.status.valid, true);
      assert.equal(up1.status.width, 320);
      assert.ok(up1.status.avatarUrl?.startsWith("/api/interviewer/avatar?image=1&v="));
    }

    const reloadedStatus = await getInterviewerAvatarStatus(db);
    assert.equal(reloadedStatus.valid, true);
    const fileRead = await readInterviewerAvatarFile(db);
    assert.equal(fileRead.ok, true);

    // 8. Admin replaces avatar -> new version URL & updated dimensions
    const png2 = makeValidPngBuffer(512, 512);
    const up2 = await saveInterviewerAvatar(
      adminSession,
      { buffer: png2, mimeType: "image/png", originalName: "female-avatar-v2.png" },
      db
    );
    assert.equal(up2.ok, true);
    if (up1.ok && up2.ok) {
      assert.notEqual(up2.status.avatarUrl, up1.status.avatarUrl);
      assert.equal(up2.status.width, 512);
    }

    // 7. Inaccessible storage file -> clear error returned
    const cfg = await getInterviewerAvatarConfig(db);
    assert.ok(cfg);
    await db.run(
      `UPDATE system_settings SET setting_value = ? WHERE setting_key = 'interviewer_avatar_config'`,
      JSON.stringify({ ...cfg, storageKey: "interviewer-avatar/missing-file.png" })
    );
    const brokenStatus = await getInterviewerAvatarStatus(db);
    assert.equal(brokenStatus.configured, true);
    assert.equal(brokenStatus.valid, false);
    assert.ok(brokenStatus.error?.includes("inaccessible"));

    console.log("ALL INTERVIEWER AVATAR TESTS PASSED IN ISOLATED SCHEMA:", schemaName);
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`).catch(() => {});
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("AVATAR TEST FAILED:", err);
  process.exit(1);
});
