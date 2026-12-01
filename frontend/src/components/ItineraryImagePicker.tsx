import { Image, Trash2 } from "lucide-react";
import type { ItineraryImage } from "backend/models/Itinerary";
import { useState } from "react";

const maximumItineraryImages = 5;
const maximumImageSize = 4 * 1024 * 1024;
const supportedImageTypes = ["image/jpeg", "image/png", "image/webp"];

function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

type ItineraryImagePickerProps = {
  newImages: string[];
  existingImages?: ItineraryImage[];
  onNewImagesChange: (images: string[]) => void;
  onExistingImagesChange?: (images: ItineraryImage[]) => void;
};

export default function ItineraryImagePicker({
  newImages,
  existingImages = [],
  onNewImagesChange,
  onExistingImagesChange,
}: ItineraryImagePickerProps) {
  const [error, setError] = useState("");
  const [isReadingImages, setIsReadingImages] = useState(false);
  const selectedImages = [...existingImages, ...newImages];

  async function chooseImages(event: React.ChangeEvent<HTMLInputElement>) {
    if (isReadingImages) return;
    const files = [...(event.target.files ?? [])];
    if (files.length === 0) return;

    if (selectedImages.length + files.length > maximumItineraryImages) {
      setError("Choose up to 5 images.");
      event.target.value = "";
      return;
    }

    const hasInvalidFile = files.some(
      (file) => !supportedImageTypes.includes(file.type) || file.size > maximumImageSize,
    );
    if (hasInvalidFile) {
      setError("Choose JPG, PNG, or WebP images up to 4 MB each.");
      event.target.value = "";
      return;
    }

    try {
      setIsReadingImages(true);
      const selectedImageData = await Promise.all(files.map(readImage));
      onNewImagesChange([...newImages, ...selectedImageData]);
      setError("");
    } catch {
      setError("Could not read one of the selected images.");
    } finally {
      setIsReadingImages(false);
      event.target.value = "";
    }
  }

  function removeImage(index: number) {
    if (index < existingImages.length) {
      const remainingExistingImages = existingImages.filter((_, imageIndex) => imageIndex !== index);
      onExistingImagesChange?.(remainingExistingImages);
      return;
    }

    const newImageIndex = index - existingImages.length;
    const remainingNewImages = newImages.filter((_, imageIndex) => imageIndex !== newImageIndex);
    onNewImagesChange(remainingNewImages);
  }

  return (
    <section className="rounded-md border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-gray-950">Trip images</h2>
        <p className="mt-1 text-sm text-gray-500">The first image becomes the cover, up to 5 images.</p>
      </div>
      <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-gray-300 px-4 py-3 text-sm font-semibold text-gray-600 hover:border-rose-300 hover:text-rose-600">
        <Image className="h-4 w-4" />
        Choose images
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={isReadingImages} className="hidden" onChange={chooseImages} />
      </label>
      {selectedImages.length > 0 && (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {selectedImages.map((image, index) => (
            <div key={typeof image === "string" ? `new-image-${index}` : image.publicId} className="relative">
              <img src={typeof image === "string" ? image : image.url} alt={`Selected trip image ${index + 1}`} className="aspect-video w-full rounded-lg object-cover" />
              <button
                type="button"
                aria-label={`Remove image ${index + 1}`}
                onClick={() => removeImage(index)}
                className="absolute right-2 top-2 rounded-full bg-white/90 p-1.5 text-gray-700 hover:text-rose-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              {index === 0 && <span className="absolute bottom-2 left-2 rounded bg-gray-950/80 px-2 py-1 text-xs font-semibold text-white">Cover</span>}
            </div>
          ))}
        </div>
      )}
      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
    </section>
  );
}
