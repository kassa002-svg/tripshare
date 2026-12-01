import { createHash } from "node:crypto";

const allowedImageFormats = "jpg,jpeg,png,webp";

function getCloudinarySettings() {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
    throw new Error("Cloudinary is not configured");
  }
  return { cloudName: CLOUDINARY_CLOUD_NAME, apiKey: CLOUDINARY_API_KEY, apiSecret: CLOUDINARY_API_SECRET };
}

export async function uploadCloudinaryImage(imageData: string) {
  const { cloudName, apiKey, apiSecret } = getCloudinarySettings();
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHash("sha256").update(`allowed_formats=${allowedImageFormats}&timestamp=${timestamp}${apiSecret}`).digest("hex");
  const form = new FormData();
  form.set("file", imageData);
  form.set("allowed_formats", allowedImageFormats);
  form.set("timestamp", timestamp);
  form.set("api_key", apiKey);
  form.set("signature", signature);
  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, { method: "POST", body: form, signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error("Cloudinary upload failed");
  const result = await response.json() as { secure_url?: string; public_id?: string };
  if (!result.secure_url) throw new Error("Cloudinary URL missing");
  return { url: result.secure_url, publicId: result.public_id };
}

export async function deleteCloudinaryImage(publicId: string): Promise<void> {
  const { cloudName, apiKey, apiSecret } = getCloudinarySettings();
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHash("sha256").update(`public_id=${publicId}&timestamp=${timestamp}${apiSecret}`).digest("hex");
  const form = new FormData();
  form.set("public_id", publicId);
  form.set("timestamp", timestamp);
  form.set("api_key", apiKey);
  form.set("signature", signature);
  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/destroy`, { method: "POST", body: form, signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error("Cloudinary deletion failed");
  const result = await response.json() as { result?: string };
  if (result.result && result.result !== "ok" && result.result !== "not found") throw new Error("Cloudinary deletion failed");
}
