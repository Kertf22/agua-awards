/** Identify the actual bytes rather than trusting the sender's MIME type. */
export function nominationImageType(bytes: Buffer, maxBytes: number) {
  if (bytes.length > maxBytes || bytes.length < 12) return null;
  if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  if (bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return "image/jpeg";
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  return null;
}

export function stickerAudioType(bytes: Buffer) {
  if (bytes.toString("latin1", 0, 4) === "OggS" && bytes.subarray(0, 512).includes("OpusHead")) return "audio/ogg";
  if (bytes.toString("latin1", 4, 8) === "ftyp") return "audio/mp4";
  return null;
}
