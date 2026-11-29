import { json, Router, type Request, type Response } from "express";
import bcrypt from "bcrypt";
import { ObjectId } from "mongodb";
import { createUser, getPublicUserById, getUserById, listFollowerUsers, listPublicUsersByIds, searchPublicUsers, setUserFollowing } from "../db";
import type { User } from "../models/User";
import { updateProfile } from "../controllers/userController";
import { authenticate } from "../middleware/authenticate";

const router = Router();

router.patch("/me", authenticate, json({ limit: "6mb" }), updateProfile);

router.get("/friends", authenticate, async (req: Request, res: Response) => {
  const currentUser = await getUserById(req.session.userId!);
  if (!currentUser) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const searchText = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const searchResults = searchText ? await searchPublicUsers(searchText) : [];
  const [following, followers] = await Promise.all([
    listPublicUsersByIds(currentUser.following),
    listFollowerUsers(currentUser.id),
  ]);

  res.json({ searchResults, following, followers });
});

router.get("/:id/follow-status", authenticate, async (req: Request, res: Response) => {
  const targetUserId = String(req.params.id).trim();
  if (!targetUserId) {
    res.status(400).json({ error: "Invalid user" });
    return;
  }

  const [currentUser, targetUser] = await Promise.all([
    getUserById(req.session.userId!),
    getUserById(targetUserId),
  ]);
  if (!currentUser || !targetUser) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  res.json({ following: currentUser.following.includes(targetUserId) });
});

router.patch("/:id/follow", authenticate, async (req: Request, res: Response) => {
  const targetUserId = String(req.params.id).trim();
  const following = req.body?.following;
  if (!targetUserId) {
    res.status(400).json({ error: "Invalid user" });
    return;
  }

  const currentUserId = req.session.userId!;

  if (!(await getUserById(targetUserId))) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const updatedUser = await setUserFollowing(currentUserId, targetUserId, following);
  if (!updatedUser) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  res.json({ following: updatedUser.following?.includes(targetUserId) ?? following });
});

router.post("/register", async (req: Request, res: Response) => {
  if (typeof req.body.password !== "string") {
    res.status(400).json({ error: "Password is required" });
    return;
  }

  const passwordHash = await bcrypt.hash(req.body.password, 10);

  const user: User = {
    id: new ObjectId().toHexString(),
    role: "user",
    googleId: null,
    email: typeof req.body.email === "string" ? req.body.email : "",
    displayName: typeof req.body.displayName === "string" ? req.body.displayName : "Traveler",
    avatar: req.body.profilePhotoUrl ?? "",
    bio: req.body.bio ?? "",
    following: [],
    savedItineraries: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    passwordHash,
  };

  await createUser(user);
  res.status(201).json({ message: "Registration successful" });
});

router.get("/:id", async (req: Request, res: Response) => {
  // testing only...
  const user = await getPublicUserById(String(req.params.id));

  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  res.json(user);
});

export default router;
