import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdir, rm} from "node:fs/promises";
import {basename, dirname, resolve} from "node:path";
import {pathToFileURL} from "node:url";

export const CREATOR_REFERENCE_ARTIFACT = Object.freeze({
  id: 15326326330,
  name: "fanmind-creator-foundation-reference-a36219bc30479ca4220b33225b89516139c26fed",
  runId: 46301157262,
  sourceHead: "bf91ebdc445acc00d3a3b521826c5fa57903d5ed",
  sha256: "570be511881b39ea9b4ba8f21a1468f4e8c4c55a424b8409219ffe4f06cc524a",
});

const API = "https://api.github.com/repos/FanMind/FanMind/actions/artifacts";
const FILES = ["legacy.json", "current.json", "manifest.json"];
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_ARCHIVE_BYTES = FILES.length * MAX_FILE_BYTES;
const DIAGNOSTICS = new Set([
  "reference_environment", "reference_metadata_unavailable", "reference_metadata_mismatch",
  "reference_download_failed", "reference_archive_size", "reference_archive_digest",
]);

// Read the verified ZIP from stdin so the original archive never needs a
// temporary file. Only copy the exact reference entries to the private directory.
const EXTRACT_REFERENCE = `
import io
import os
import sys
import zipfile

destination, limit, *names = sys.argv[1:]
limit = int(limit)
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as archive:
    for name in names:
        entries = [entry for entry in archive.infolist() if entry.filename == name]
        if len(entries) != 1 or entries[0].file_size > limit:
            raise ValueError("invalid reference entry")
        with archive.open(entries[0]) as source:
            contents = source.read(limit + 1)
        if len(contents) != entries[0].file_size:
            raise ValueError("invalid reference size")
        fd = os.open(os.path.join(destination, name), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as target:
            target.write(contents)
`;

async function readArchive(response) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > MAX_ARCHIVE_BYTES) throw new Error("reference_archive_size");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, bytes);
}

export async function loadCreatorReference(destination, {
  runnerTemp, token, fetchImpl = fetch, pin = CREATOR_REFERENCE_ARTIFACT,
} = {}) {
  if (!runnerTemp || !token || !destination ||
      destination !== resolve(destination) || dirname(destination) !== resolve(runnerTemp) ||
      !/^creator-[a-z-]+-reference$/u.test(basename(destination))) {
    throw new Error("reference_environment");
  }
  const url = `${API}/${pin.id}`;
  const headers = {Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json"};
  const metadata = await fetchImpl(url, {
    headers, redirect: "error", signal: AbortSignal.timeout(15000),
  });
  if (!metadata.ok) throw new Error("reference_metadata_unavailable");
  const artifact = await metadata.json();
  if (artifact.id !== pin.id || artifact.expired !== false ||
      artifact.name !== pin.name || artifact.workflow_run?.id !== pin.runId ||
      artifact.workflow_run?.head_sha !== pin.sourceHead ||
      artifact.digest !== `sha256:${pin.sha256}` || artifact.archive_download_url !== `${url}/zip`) {
    throw new Error("reference_metadata_mismatch");
  }

  const redirect = await fetchImpl(`${url}/zip`, {
    headers, redirect: "manual", signal: AbortSignal.timeout(15000),
  });
  const location = redirect.headers.get("location");
  if (redirect.status !== 302 || !location) throw new Error("reference_download_failed");
  const downloadUrl = new URL(location);
  if (downloadUrl.protocol !== "https:" || downloadUrl.username || downloadUrl.password) {
    throw new Error("reference_download_failed");
  }
  // The signed URL is sufficient. Do not send the GitHub token to storage.
  const download = await fetchImpl(downloadUrl, {redirect: "error", signal: AbortSignal.timeout(30000)});
  if (!download.ok || !download.body) throw new Error("reference_download_failed");
  const data = await readArchive(download);
  if (createHash("sha256").update(data).digest("hex") !== pin.sha256) {
    throw new Error("reference_archive_digest");
  }

  await mkdir(destination, {mode: 0o700});
  try {
    execFileSync("python3", ["-I", "-c", EXTRACT_REFERENCE, destination, String(MAX_FILE_BYTES), ...FILES], {
      input: data, timeout: 10000, stdio: ["pipe", "pipe", "pipe"],
      env: {PATH: process.env.PATH ?? "/usr/bin:/bin"},
    });
  } catch (error) {
    await rm(destination, {recursive: true, force: true});
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await loadCreatorReference(process.argv[2], {
      runnerTemp: process.env.RUNNER_TEMP,
      token: process.env.GH_TOKEN,
    });
  } catch (error) {
    const reason = DIAGNOSTICS.has(error?.message) ? error.message : "reference_load_failed";
    console.error(`CREATOR_REFERENCE_LOAD=BLOCK:${reason}`);
    process.exitCode = 1;
  }
}
