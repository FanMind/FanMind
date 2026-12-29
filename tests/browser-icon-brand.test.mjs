import assert from "node:assert/strict";
import test from "node:test";
import { access, readFile } from "node:fs/promises";

const layoutPath = "src/app/layout.tsx";
const workspaceShellPath = "src/components/WorkspaceShell.tsx";
const socialAvatarPath = "public/assets/fanmind-social-avatar.png";
const removedBrowserIconPaths = [
  "src/app/favicon.ico",
  "src/app/icon.tsx",
  "src/app/apple-icon.tsx",
  "src/lib/fanmindBrowserIcon.tsx",
];

test("browser and Apple icons use Zeichen A, the collapsed sidebar keeps the social avatar", async () => {
  const [layout, workspaceShell, socialAvatar] = await Promise.all([
    readFile(layoutPath, "utf8"),
    readFile(workspaceShellPath, "utf8"),
    readFile(socialAvatarPath),
  ]);

  assert.match(layout, /browserIconRevision = "fanmind-zeichen-a-20261229"/u);
  for (const file of ["favicon.ico", "favicon.svg", "favicon-32.png", "apple-touch-icon.png"]) {
    assert.ok(
      layout.includes(`\`/${file}?v=\${browserIconRevision}\``),
      `${file} must be declared with the cache revision`,
    );
    await access(`public/${file}`);
  }

  const [ico, favicon, apple] = await Promise.all([
    readFile("public/favicon.ico"),
    readFile("public/favicon-32.png"),
    readFile("public/apple-touch-icon.png"),
  ]);
  assert.deepEqual([...ico.subarray(0, 4)], [0, 0, 1, 0], "favicon.ico must be a real ICO");
  assert.equal(favicon.readUInt32BE(16), 32);
  assert.equal(apple.readUInt32BE(16), 180);
  assert.equal(apple.readUInt32BE(20), 180);
  assert.match(workspaceShell, /src="\/assets\/fanmind-social-avatar\.png"/u);

  assert.deepEqual(
    [...socialAvatar.subarray(0, 8)],
    [137, 80, 78, 71, 13, 10, 26, 10],
    "the confirmed social avatar must remain a PNG",
  );
  assert.equal(socialAvatar.readUInt32BE(16), 96);
  assert.equal(socialAvatar.readUInt32BE(20), 96);
});

test("no generated or obsolete browser icon source competes with the confirmed social avatar", async () => {
  for (const path of removedBrowserIconPaths) {
    await assert.rejects(
      access(path),
      /ENOENT/u,
      `${path} must stay absent so browsers receive only the static Zeichen A files`,
    );
  }
});
