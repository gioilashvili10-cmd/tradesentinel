/** Realm Pulse: the data calls. All permissions are enforced in the database (see the 20261228 migration). */
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

// the new tables are not in the generated types yet
const db = supabase as unknown as SupabaseClient;
const BUCKET = "social-images";

export type Post = {
  id: string;
  author_id: string;
  username: string;
  avatar_url: string | null;
  body: string;
  image_path: string | null;
  parent_id: string | null;
  created_at: string;
  activity_at: string;
  reposted_by: string | null;
  likes: number;
  reposts: number;
  replies: number;
  liked: boolean;
  reposted: boolean;
  reports: number;
};
export type Person = { user_id: string; username: string; avatar_url: string | null };
export type Profile = Person & { followers: number; following: number; posts: number; am_following: boolean; i_blocked: boolean };
export type FeedMode = "all" | "following" | "author" | "thread";

/** The database part has not been run yet. */
export class NotInstalled extends Error {}

function check(error: { code?: string; message: string } | null) {
  if (!error) return;
  if (error.code === "PGRST202" || error.code === "PGRST205" || error.code === "42P01" || error.code === "42883") throw new NotInstalled(error.message);
  if (error.message.includes("SLOW_DOWN")) throw new Error("You're posting very fast. Wait a minute and try again.");
  throw new Error(error.message);
}

export async function fetchFeed(mode: FeedMode, target: string | null = null, before: string | null = null, limit = 30): Promise<Post[]> {
  const { data, error } = await db.rpc("social_feed", { p_mode: mode, p_target: target, p_before: before, p_limit: limit });
  check(error);
  return (data ?? []) as Post[];
}

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await db.rpc("social_profile", { p_user: userId });
  check(error);
  return ((data ?? []) as Profile[])[0] ?? null;
}

export async function fetchPeople(query = "", limit = 5): Promise<Person[]> {
  const { data, error } = await db.rpc("social_people", { p_query: query, p_limit: limit });
  check(error);
  return (data ?? []) as Person[];
}

export const imageUrl = (path: string) => db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

/** Shrinks a photo in the browser before upload, so pictures don't fill the storage. GIFs stay as they are. */
async function shrink(file: File): Promise<{ blob: Blob; ext: string }> {
  if (file.type === "image/gif") {
    if (file.size > 4 * 1024 * 1024) throw new Error("GIFs can be up to 4 MB");
    return { blob: file, ext: "gif" };
  }
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error("That file isn't a picture this browser can read");
  });
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/webp", 0.82));
  if (!blob) throw new Error("Couldn't prepare the picture");
  return { blob, ext: blob.type === "image/webp" ? "webp" : "png" };
}

export async function createPost(userId: string, body: string, file: File | null, parentId: string | null = null) {
  let path: string | null = null;
  if (file) {
    const { blob, ext } = await shrink(file);
    path = `${userId}/${crypto.randomUUID()}.${ext}`;
    const up = await db.storage.from(BUCKET).upload(path, blob, { contentType: blob.type });
    if (up.error) throw new Error(up.error.message);
  }
  const { error } = await db.from("social_posts").insert({ author_id: userId, body: body.trim(), image_path: path, parent_id: parentId });
  if (error && path) await db.storage.from(BUCKET).remove([path]);
  check(error);
}

export async function deletePost(post: Post) {
  const { error } = await db.from("social_posts").delete().eq("id", post.id);
  check(error);
  if (post.image_path) await db.storage.from(BUCKET).remove([post.image_path]);
}

async function toggle(table: string, row: Record<string, string>, on: boolean) {
  if (on) {
    const { error } = await db.from(table).insert(row);
    if (error && error.code !== "23505") check(error);
  } else {
    const { error } = await db.from(table).delete().match(row);
    check(error);
  }
}
export const setLike = (userId: string, postId: string, on: boolean) => toggle("social_likes", { user_id: userId, post_id: postId }, on);
export const setRepost = (userId: string, postId: string, on: boolean) => toggle("social_reposts", { user_id: userId, post_id: postId }, on);
export const setFollow = (userId: string, other: string, on: boolean) => toggle("social_follows", { follower_id: userId, followee_id: other }, on);
export const setBlock = (userId: string, other: string, on: boolean) => toggle("social_blocks", { blocker_id: userId, blocked_id: other }, on);

export async function reportPost(userId: string, postId: string, reason: string) {
  const { error } = await db.from("social_reports").insert({ reporter_id: userId, post_id: postId, reason: reason.slice(0, 300) });
  if (error && error.code !== "23505") check(error);
}
