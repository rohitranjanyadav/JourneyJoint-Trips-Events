import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { AlbumLinkBody, MAX_HIGHLIGHT_PHOTO_BYTES, MAX_HIGHLIGHT_PHOTOS } from "../contract/memories.ts";

describe("trip memory validation", () => {
  it("accepts HTTPS album links from only the supported Google hosts", () => {
    for (const url of [
      "https://drive.google.com/drive/folders/abc",
      "https://photos.google.com/share/abc",
      "https://photos.app.goo.gl/abc",
    ]) {
      assert.equal(AlbumLinkBody.safeParse({ title: "Trip photos", url }).success, true);
    }
  });

  it("rejects other protocols, domains, credentials, and custom ports", () => {
    for (const url of [
      "http://drive.google.com/drive/folders/abc",
      "https://drive.google.com.evil.example/folder",
      "https://evil.example/?next=https://photos.google.com",
      "https://user@drive.google.com/drive/folders/abc",
      "https://drive.google.com:8443/drive/folders/abc",
      "javascript:alert(1)",
    ]) {
      assert.equal(AlbumLinkBody.safeParse({ title: "Trip photos", url }).success, false, url);
    }
  });

  it("sets the highlight photo limits", () => {
    assert.equal(MAX_HIGHLIGHT_PHOTOS, 20);
    assert.equal(MAX_HIGHLIGHT_PHOTO_BYTES, 10 * 1024 * 1024);
  });

  it("requires a non-empty bounded album title", () => {
    const url = "https://photos.google.com/share/abc";
    assert.equal(AlbumLinkBody.safeParse({ title: "  ", url }).success, false);
    assert.equal(AlbumLinkBody.safeParse({ title: "x".repeat(101), url }).success, false);
  });
});
