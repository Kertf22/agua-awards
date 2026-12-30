import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { MAX_NOMINEE_IMAGE_UPLOAD_BYTES } from "../../src/lib/types.ts";

const run = promisify(execFile);

// WhatsApp GIFs arrive as MP4. A seekable input also handles files with the index at the end.
export async function convertMedia(input: Buffer, kind: "gif" | "audio") {
  const dir = await mkdtemp(join(tmpdir(), "agua-media-"));
  try {
    const file = join(dir, "source");
    await writeFile(file, input, { mode: 0o600 });
    const format = input.toString("ascii", 0, 4) === "OggS" ? "ogg" : "mov";
    const options = kind === "gif"
      ? ["-an", "-vf", "fps=10,scale=320:320:force_original_aspect_ratio=decrease", "-frames:v", "121", "-f", "gif"]
      : ["-filter_complex", "[0:a]showwavespic=s=640x240:colors=0x31e5db:scale=sqrt[out]", "-map", "[out]", "-frames:v", "1", "-c:v", "png", "-f", "image2pipe"];
    const { stdout } = await run("ffmpeg", ["-nostdin", "-v", "error", "-protocol_whitelist", "file", "-threads", "2",
      "-f", format, "-i", file, ...options, "pipe:1"], { encoding: "buffer", timeout: 15000, maxBuffer: 20 * 1024 * 1024 });
    const image = sharp(stdout, { animated: true, limitInputPixels: 16_000_000 });
    if (kind === "gif" && ((await image.metadata()).pages ?? 1) > 120) throw new Error("GIF longo");
    const data = await (kind === "audio" ? image.flatten({ background: "#063448" }) : image).webp({ quality: 78 }).toBuffer();
    if (data.length > MAX_NOMINEE_IMAGE_UPLOAD_BYTES) throw new Error("Arquivo grande");
    return data;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
