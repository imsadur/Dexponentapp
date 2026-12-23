import assert from "node:assert/strict";
import test from "node:test";
import { cleanVideos, embedUrl, parseVideoUrl, sourceLabel, thumbnailUrl, videoErrors, type DtfVideo } from "../src/domain/videos";

test("YouTube links in their common shapes resolve to one canonical video", () => {
  for (const url of [
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10",
    "youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtu.be/dQw4w9WgXcQ",
    "https://m.youtube.com/shorts/dQw4w9WgXcQ",
    "https://www.youtube.com/embed/dQw4w9WgXcQ",
  ]) {
    const src = parseVideoUrl(url);
    assert.deepEqual(src, { kind: "youtube", id: "dQw4w9WgXcQ", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }, url);
  }
  assert.equal(embedUrl(parseVideoUrl("youtu.be/dQw4w9WgXcQ")!), "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&modestbranding=1");
});

test("Vimeo and direct https files are accepted; everything else is rejected", () => {
  assert.deepEqual(parseVideoUrl("https://vimeo.com/76979871"), { kind: "vimeo", id: "76979871", url: "https://vimeo.com/76979871" });
  assert.equal(parseVideoUrl("https://player.vimeo.com/video/76979871")?.kind, "vimeo");
  assert.equal(parseVideoUrl("https://cdn.example.com/a/walkthrough.mp4")?.kind, "direct");
  assert.equal(embedUrl(parseVideoUrl("https://cdn.example.com/a/walkthrough.mp4")!), null);
  for (const bad of ["", "javascript:alert(1)", "http://cdn.example.com/a.mp4", "https://youtu.be/short", "https://example.com/page", "https://youtube.com/channel/abc"]) {
    assert.equal(parseVideoUrl(bad), null, bad);
  }
});

test("thumbnails, labels and validation", () => {
  const yt: DtfVideo = { id: "1", title: "Walkthrough", description: "", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", at: "2026-12-01T00:00:00Z" };
  const file: DtfVideo = { id: "2", title: "AMA", description: "", file: { name: "ama.mp4", size: 1, type: "video/mp4" }, poster: "data:image/jpeg;base64,AA", at: "2026-12-01T00:00:00Z" };
  assert.equal(thumbnailUrl(yt), "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg");
  assert.equal(thumbnailUrl(file), "data:image/jpeg;base64,AA");
  assert.equal(sourceLabel(yt), "YouTube");
  assert.equal(sourceLabel(file), "Uploaded video");
  assert.deepEqual(videoErrors({ title: "", description: "", url: "", hasFile: false }), { title: "Give the video a title.", url: "Paste a link or upload a video file." });
  assert.deepEqual(videoErrors({ title: "Walkthrough", description: "", url: "", hasFile: true }), {});
  assert.ok(videoErrors({ title: "x", description: "d".repeat(241), url: "https://youtu.be/dQw4w9WgXcQ", hasFile: false }).description);
  assert.deepEqual(cleanVideos([yt, file, { id: "3", title: "", url: yt.url }, { id: "4", title: "Bad", url: "https://example.com" }, null]).map((v) => v.id), ["1", "2"]);
  assert.deepEqual(cleanVideos("nope"), []);
});
