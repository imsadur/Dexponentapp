"use client";
import { useCallback, useEffect, useState } from "react";
import { POSTS_KEY, parsePosts, type DtfPost } from "@/domain/community";

/**
 * Subscriber posts, kept in this browser (Preview) until a community backend exists.
 * Synced across tabs; writes throw when storage is full or blocked, so nothing is shown as posted.
 */
const EVENT = "fm:dtf-posts-changed";
const read = () => {
  try {
    return parsePosts(window.localStorage.getItem(POSTS_KEY));
  } catch {
    return [];
  }
};
const write = (list: DtfPost[]) => {
  window.localStorage.setItem(POSTS_KEY, JSON.stringify(list));
  window.dispatchEvent(new Event(EVENT));
};

export function usePosts() {
  const [posts, setPosts] = useState<DtfPost[]>([]);
  useEffect(() => {
    const refresh = () => setPosts(read());
    refresh();
    const onStorage = (e: StorageEvent) => e.key === POSTS_KEY && refresh();
    window.addEventListener("storage", onStorage);
    window.addEventListener(EVENT, refresh);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(EVENT, refresh);
    };
  }, []);
  const add = useCallback((post: DtfPost) => write([...read(), post]), []);
  /** Only the author can remove a post. */
  const remove = useCallback((id: string, author: string) => write(read().filter((p) => !(p.id === id && p.author === author.toLowerCase()))), []);
  return { posts, add, remove };
}
