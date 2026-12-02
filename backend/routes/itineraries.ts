import { json, Router, type Request, type Response } from "express";
import { ObjectId } from "mongodb";
import { countComments, createComment, createItinerary, deleteItinerary, getCommentAuthors, getItineraryById, getDB, hasItinerary, listComments, listItineraries, listNearbyItineraries, listUserItineraries, toggleItineraryLike, setItinerary } from "../db";
const router = Router();

import { authenticate } from "../middleware/authenticate";
import { toGeoPoint } from "../models/geo";
import type {
  CreateItineraryBody,
  Itinerary,
  ItineraryItem,
} from "../models/Itinerary";
import type { Comment } from "../models/Comment";
import { deleteUploadedImages, removeUnusedItineraryImages, updateItineraryImages, uploadItineraryImages } from "../controllers/itineraryImageController";

router.get("/:id/comments/count", async (req: Request, res: Response) => {
  const itineraryId = String(req.params.id);
  if (!(await hasItinerary(itineraryId))) {
    res.status(404).json({ error: "Itinerary does not exist" });
    return;
  }
  const count = await countComments(itineraryId);
  res.json({ count });
});

router.get("/:id/comments", async (req: Request, res: Response) => {
  const itineraryId = String(req.params.id);
  if (!(await hasItinerary(itineraryId))) {
    res.status(404).json({ error: "Itinerary does not exist" });
    return;
  }

  const comments = await listComments(itineraryId);
  const authorIds = [...new Set(comments.map((comment) => comment.authorId))];
  const authors = await getCommentAuthors(authorIds);
  const usernamesById = new Map(authors.map((author) => [author.id, author.displayName]));
  const avatarsById = new Map(authors.map((author) => [author.id, author.avatar]));

  res.json(comments.map((comment) => ({
    ...comment,
    username: comment.username || usernamesById.get(comment.authorId) || "Former traveler",
    avatar: avatarsById.get(comment.authorId) || null,
  })));
});

router.post("/:id/comments", authenticate, async (req: Request, res: Response) => {
  const itineraryId = String(req.params.id);
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  const itemId = req.body?.itemId == null ? null : req.body.itemId;
  if (!text || text.length > 2000) {
    res.status(400).json({ error: "Comment must be between 1 and 2000 characters" });
    return;
  }
  if (itemId !== null && typeof itemId !== "string") {
    res.status(400).json({ error: "Invalid itinerary stop" });
    return;
  }

  const itinerary = await getItineraryById(itineraryId);
  if (!itinerary) {
    res.status(404).json({ error: "Itinerary does not exist" });
    return;
  }
  if (itemId && !itinerary.items.some((item) => item.id === itemId)) {
    res.status(400).json({ error: "Stop does not belong to this itinerary" });
    return;
  }

  const now = new Date().toISOString();
  const comment: Comment = {
    id: new ObjectId().toHexString(), itineraryId, itemId,
    authorId: req.session.userId!, username: "", text, createdAt: now, updatedAt: now,
  };
  const authors = await getCommentAuthors([comment.authorId]);
  comment.username = authors[0]?.displayName || "Traveler";
  await createComment(comment);
  res.status(201).json({ ...comment, avatar: authors[0]?.avatar || null });
});

router.post("/", authenticate, json({ limit: "30mb" }), async (req: Request, res: Response) => {
  const body = req.body as CreateItineraryBody;

  if (!body.title || !Array.isArray(body.items) || body.items.length === 0) {
    res.status(400).json({ error: "Add a title and at least one stop" });
    return;
  }

  const now = new Date().toISOString();
  const itineraryId = new ObjectId().toHexString();

  const itinerary: Itinerary = {
    id: itineraryId,
    authorId: req.session.userId!,
    title: body.title,
    description: body.description ?? "",
    items: body.items.map((item, index) => ({
      id: new ObjectId().toHexString(),
      itineraryId,
      name: item.name,
      description: item.description ?? "",
      photoUrl: "",
      placeId: item.placeId,
      address: item.address,
      location: toGeoPoint(item.location),
      category: item.category,
      order: index,
      createdAt: now,
      updatedAt: now,
    })),
    images: [],
    likes: [],
    likesCount: 0,
    copiedFrom: null,
    createdAt: now,
    updatedAt: now,
  };

  const imageUpload = await uploadItineraryImages(body.images);
  if ("error" in imageUpload) {
    res.status(imageUpload.status).json({ error: imageUpload.error });
    return;
  }
  itinerary.images = imageUpload.images;

  try {
    await createItinerary(itinerary);
  } catch (error) {
    await deleteUploadedImages(imageUpload.images);
    throw error;
  }

  res.status(201).json({ message: "Itinerary saved", id: itineraryId });
});

router.get("/", async (req: Request, res: Response) => {
  const authorId = typeof req.query.authorId === "string" ? req.query.authorId : undefined;
  const itineraries = authorId
    ? await listUserItineraries(authorId)
    : await listItineraries();

  res.json(itineraries);
});

router.get("/nearby", async (req: Request, res: Response) => {
  const north = Number(req.query.north);
  const south = Number(req.query.south);
  const east = Number(req.query.east);
  const west = Number(req.query.west);

  const itineraries = await listNearbyItineraries(north, south, east, west);

  res.json(itineraries);
});

router.get("/owned", authenticate, async (req: Request, res: Response) => {
  const itineraries = await listUserItineraries(req.session.userId!);

  res.json(itineraries);
});

router.get("/:id", async (req: Request, res: Response) => {
  const itinerary = await getItineraryById(String(req.params.id));

  if (!itinerary) {
    res.status(404).json({ error: "Itinerary does not exist" });
    return;
  }

  res.json(itinerary);
});


router.patch("/:id/likes", authenticate, async (req: Request, res: Response) => {
  const userId = req.session.userId!;
  const itinerary = await toggleItineraryLike(String(req.params.id), userId);

  if (!itinerary) {
    res.status(404).json({ error: "Itinerary does not exist" });
    return;
  }

  res.json({
    liked: itinerary.likes.includes(userId),
    likes: itinerary.likes,
    likesCount: itinerary.likesCount,
  });
});

router.patch("/:id", authenticate, async (req: Request, res: Response) => {
  const itineraryId = String(req.params.id);
  const old = await getItineraryById(itineraryId);

  if (!old) {
    res.status(404).json({ error: "Itinerary does not exist" });
    return;
  }
  if (old.authorId !== req.session.userId) {
    res.status(403).json({ error: "Only the itinerary owner can edit it" });
    return;
  }

  const now = new Date().toISOString();
  const items: ItineraryItem[] = (req.body.items ?? old.items).map(
    (item: Partial<ItineraryItem>, index: number) => {
      const oldItem =
        old.items.find((existingItem) => existingItem.id === item.id) ??
        old.items[index];

      return {
        id: item.id ?? new ObjectId().toHexString(),
        itineraryId,
        name: item.name ?? oldItem?.name ?? "",
        description: item.description ?? oldItem?.description ?? "",
        photoUrl: item.photoUrl ?? oldItem?.photoUrl ?? "",
        placeId: item.placeId ?? oldItem?.placeId ?? "",
        address: item.address ?? oldItem?.address ?? "",
        location: item.location ??
          oldItem?.location ?? {
            type: "Point",
            coordinates: [0, 0],
          },
        category: item.category ?? oldItem?.category ?? null,
        order: item.order ?? oldItem?.order ?? index,
        createdAt: item.createdAt ?? oldItem?.createdAt ?? now,
        updatedAt: now,
      };
    },
  );

  const updatedItinerary: Itinerary = {
    ...old,
    authorId: old.authorId,
    title: req.body.title ?? old.title,
    description: req.body.description ?? old.description,
    items,
    likes: old.likes,
    likesCount: old.likesCount,
    copiedFrom: req.body.copiedFrom ?? old.copiedFrom,
    updatedAt: now,
  };

  await setItinerary(itineraryId, updatedItinerary);

  res.json(updatedItinerary);
});

router.delete("/:id", authenticate, async (req: Request, res: Response) => {
  const itineraryId = String(req.params.id);
  const itinerary = await getItineraryById(itineraryId);

  if (!itinerary) {
    res.status(404).json({ error: "Itinerary does not exist" });
    return;
  }
  if (itinerary.authorId !== req.session.userId) {
    res.status(403).json({ error: "Only the itinerary owner can delete it" });
    return;
  }

  const deleted = await deleteItinerary(itineraryId);

  if (!deleted) {
    res.status(404).json({ error: "Itinerary does not exist" });
    return;
  }

  await removeUnusedItineraryImages(itineraryId, itinerary.images ?? [], []);

  res.sendStatus(204);
});

router.patch("/:id/map", authenticate, json({ limit: "30mb" }), async (req: Request, res: Response) => {
  const body = req.body as CreateItineraryBody;
  const itineraries = getDB().collection<Itinerary>("itineraries");

  const old = await itineraries.findOne({ id: req.params.id });
  if (!old) {
    res.status(404).json({ error: "Itinerary does not exist" });
    return;
  }
  if (old.authorId !== req.session.userId) {
    res.status(403).json({ error: "You can only edit your own itineraries" });
    return;
  }
  if (!body.title || !Array.isArray(body.items) || body.items.length === 0) {
    res.status(400).json({ error: "Add a title and at least one stop" });
    return;
  }

  const now = new Date().toISOString();

  const items: ItineraryItem[] = body.items.map((item, index) => ({
    id: new ObjectId().toHexString(),
    itineraryId: old.id,
    name: item.name,
    description: item.description ?? "",
    photoUrl: "",
    placeId: item.placeId,
    address: item.address,
    location: toGeoPoint(item.location),
    category: item.category,
    order: index,
    createdAt: now,
    updatedAt: now,
  }));

  const imageUpdate = await updateItineraryImages(body.images, old.images ?? []);
  if ("error" in imageUpdate) {
    res.status(imageUpdate.status).json({ error: imageUpdate.error });
    return;
  }

  let updated;
  try {
    updated = await itineraries.findOneAndUpdate(
      { id: old.id },
      {
        $set: {
          title: body.title,
          description: body.description ?? old.description,
          items,
          images: imageUpdate.images,
          updatedAt: now,
        },
      },
      { projection: { _id: 0 }, returnDocument: "after" },
    );
  } catch (error) {
    await deleteUploadedImages(imageUpdate.newImages);
    throw error;
  }

  if (!updated) {
    await deleteUploadedImages(imageUpdate.newImages);
    res.status(404).json({ error: "Itinerary does not exist" });
    return;
  }

  await removeUnusedItineraryImages(old.id, old.images ?? [], imageUpdate.images);

  res.json(updated);
});

router.delete("/:id/map", authenticate, async (req: Request, res: Response) => {
  const itineraries = getDB().collection<Itinerary>("itineraries");

  const itinerary = await itineraries.findOne({ id: req.params.id });
  if (!itinerary) {
    res.status(404).json({ error: "Itinerary does not exist" });
    return;
  }
  if (itinerary.authorId !== req.session.userId) {
    res.status(403).json({ error: "You can only delete your own itineraries" });
    return;
  }

  await itineraries.deleteOne({ id: itinerary.id });
  await removeUnusedItineraryImages(itinerary.id, itinerary.images ?? [], []);

  res.sendStatus(204);
});

export default router;
