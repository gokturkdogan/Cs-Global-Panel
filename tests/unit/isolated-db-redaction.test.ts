import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

/**
 * PHASE 12.1 (SEC-19): `scripts/test/isolated-db.ts`, `docker run` başarısız olduğunda tam komut satırını
 * (geçici şifreler dahil) yazdırmamalı. Gerçek Docker kullanılmaz: PATH'in başına her çağrıda başarısız olan
 * sahte bir `docker` konur.
 */
describe("isolated-db hata redaksiyonu — SEC-19", () => {
  const fakeBin = mkdtempSync(join(tmpdir(), "cs-fake-docker-"));
  writeFileSync(join(fakeBin, "docker"), "#!/bin/sh\necho 'docker: daemon yok' >&2\nexit 1\n");
  chmodSync(join(fakeBin, "docker"), 0o755);
  afterAll(() => rmSync(fakeBin, { recursive: true, force: true }));

  it("docker başlatılamazsa yalnızca çıkış kodu raporlanır; şifre/komut satırı/bağlantı adresi yok", () => {
    const run = spawnSync(process.execPath, ["scripts/test/isolated-db.ts", "true"], {
      env: { ...process.env, PATH: `${fakeBin}:${process.env.PATH ?? ""}` },
      encoding: "utf8",
      timeout: 30_000,
    });
    const output = `${run.stdout}\n${run.stderr}`;
    expect(run.status).toBe(1);
    expect(output).toContain("[isolated-db] komut başarısız (çıkış kodu 1)");
    expect(output).toContain("[isolated-db] geçici container silindi");
    for (const leak of [
      "POSTGRES_PASSWORD",
      "Command failed",
      "docker run",
      "postgresql://",
      "cs_isolated_owner",
    ]) {
      expect(output, leak).not.toContain(leak);
    }
    expect(output).not.toMatch(/[0-9a-f]{48}/); // geçici şifre biçimi (24 bayt hex)
  });
});
