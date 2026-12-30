import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fanMindOgAlt, fanMindOgImage } from "./brandMetadata";

export const alt = fanMindOgAlt;
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

// Die Vorschau ist eine feste Datei; diese Route liefert dieselbe Datei aus.
export default async function OpenGraphImage() {
  const image = await readFile(join(process.cwd(), "public", fanMindOgImage));
  return new Response(new Uint8Array(image), {
    headers: { "content-type": contentType },
  });
}
