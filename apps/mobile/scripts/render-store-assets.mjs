#!/usr/bin/env node

import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const mobileRoot = resolve(fileURLToPath(new URL("../", import.meta.url)));
const brandingRoot = resolve(mobileRoot, "assets/branding");
const storeRoot = resolve(mobileRoot, "assets/store");

await mkdir(storeRoot, { recursive: true });

// Die Feature-Grafik wird nicht mehr gerendert: google-play-feature-graphic.png
// ist die freigegebene Vorlage (Zeichen A) und darf nicht ueberschrieben werden.
await sharp(resolve(brandingRoot, "fanmind-app-icon.png"))
  .resize(512, 512, { fit: "fill" })
  .toColourspace("srgb")
  .ensureAlpha(1)
  .png({ compressionLevel: 9, palette: false })
  .toFile(resolve(storeRoot, "google-play-icon.png"));

console.log("MOBILE_STORE_ASSETS=rendered");
