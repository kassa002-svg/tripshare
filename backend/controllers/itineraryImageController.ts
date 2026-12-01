import { hasItineraryImageReference } from "../db";
import type { ItineraryImage } from "../models/Itinerary";
import { deleteCloudinaryImage, uploadCloudinaryImage } from "./cloudinaryController";

const maximumItineraryImages = 5;
const maximumImageSize = 4 * 1024 * 1024;

type ImageUploadResult = { images: ItineraryImage[] };
type ImageError = { error: string; status: 400 | 502 };
type ImageUpdateResult = { images: ItineraryImage[]; newImages: ItineraryImage[] };

function validateImageData(imageData: string): string | null {
  const encodedImage = imageData.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/)?.[2];
  if (!encodedImage) return "Choose a JPG, PNG, or WebP image";

  const imageBytes = Buffer.from(encodedImage, "base64");
  if (imageBytes.length === 0 || imageBytes.length > maximumImageSize) return "Each image must be 4 MB or smaller";
  return null;
}

export async function deleteUploadedImages(images: ItineraryImage[]): Promise<void> {
  for (const image of images) {
    try {
      await deleteCloudinaryImage(image.publicId);
    } catch (error) {
      console.error("Could not delete uploaded itinerary image", error);
    }
  }
}

export async function uploadItineraryImages(imageData: unknown): Promise<ImageUploadResult | ImageError> {
  if (imageData === undefined) return { images: [] };
  if (!Array.isArray(imageData) || imageData.length > maximumItineraryImages) {
    return { error: "Choose up to 5 images", status: 400 };
  }

  const uploadedImages: ItineraryImage[] = [];
  const seenImages = new Set<string>();

  for (const imageDataUrl of imageData) {
    if (typeof imageDataUrl !== "string") {
      await deleteUploadedImages(uploadedImages);
      return { error: "Invalid itinerary image", status: 400 };
    }
    if (seenImages.has(imageDataUrl)) {
      await deleteUploadedImages(uploadedImages);
      return { error: "The same image cannot be added twice", status: 400 };
    }
    seenImages.add(imageDataUrl);

    const validationError = validateImageData(imageDataUrl);
    if (validationError) {
      await deleteUploadedImages(uploadedImages);
      return { error: validationError, status: 400 };
    }

    try {
      const uploadedImage = await uploadCloudinaryImage(imageDataUrl);
      if (!uploadedImage.publicId) throw new Error("Cloudinary public ID missing");
      uploadedImages.push({ url: uploadedImage.url, publicId: uploadedImage.publicId });
    } catch {
      await deleteUploadedImages(uploadedImages);
      return { error: "Could not upload itinerary images", status: 502 };
    }
  }

  return { images: uploadedImages };
}

export async function updateItineraryImages(requestedImages: unknown, previousImages: ItineraryImage[]): Promise<ImageUpdateResult | ImageError> {
  if (requestedImages === undefined) return { images: previousImages, newImages: [] };
  if (!Array.isArray(requestedImages) || requestedImages.length > maximumItineraryImages) {
    return { error: "Choose up to 5 images", status: 400 };
  }

  const knownImages = new Map<string, ItineraryImage>();
  for (const image of previousImages) knownImages.set(image.publicId, image);

  const retainedImages: ItineraryImage[] = [];
  const newImageData: string[] = [];
  const seenReferences = new Set<string>();

  for (const image of requestedImages) {
    if (typeof image === "string") {
      if (seenReferences.has(image)) {
        return { error: "The same image cannot be added twice", status: 400 };
      }
      seenReferences.add(image);
      newImageData.push(image);
      continue;
    }

    if (!image || typeof image !== "object") {
      return { error: "Invalid itinerary image", status: 400 };
    }
    const imageReference = image as { publicId?: unknown; url?: unknown };
    if (typeof imageReference.publicId !== "string" || typeof imageReference.url !== "string") {
      return { error: "Invalid itinerary image", status: 400 };
    }
    if (seenReferences.has(imageReference.publicId)) {
      return { error: "The same image cannot be added twice", status: 400 };
    }

    const retainedImage = knownImages.get(imageReference.publicId);
    if (!retainedImage || retainedImage.url !== imageReference.url) {
      return { error: "Invalid itinerary image", status: 400 };
    }

    seenReferences.add(imageReference.publicId);
    retainedImages.push(retainedImage);
  }

  const uploadedImages = await uploadItineraryImages(newImageData);
  if ("error" in uploadedImages) return uploadedImages;
  return {
    images: [...retainedImages, ...uploadedImages.images],
    newImages: uploadedImages.images,
  };
}

export async function removeUnusedItineraryImages(itineraryId: string, previousImages: ItineraryImage[], currentImages: ItineraryImage[]): Promise<void> {
  const currentImageIds = new Set<string>();
  for (const image of currentImages) {
    currentImageIds.add(image.publicId);
  }

  const removedImages: ItineraryImage[] = [];
  for (const image of previousImages) {
    if (!currentImageIds.has(image.publicId)) removedImages.push(image);
  }

  if (removedImages.length === 0) return;

  for (const image of removedImages) {
    if (await hasItineraryImageReference(image.publicId, itineraryId)) continue;
    try {
      await deleteCloudinaryImage(image.publicId);
    } catch (error) {
      console.error("Could not delete removed itinerary image", error);
    }
  }
}

