import assert from "node:assert/strict";
import test from "node:test";
import { isSafeRasterImage, safeRasterExtension } from "../../src/lib/upload-security.mjs";

function fakeFile(type, bytes) {
  const data = Uint8Array.from(bytes);
  return {
    type,
    size: data.byteLength,
    slice(start, end) {
      return {
        async arrayBuffer() {
          return data.slice(start, end).buffer;
        },
      };
    },
  };
}

test("accepts matching raster MIME types and file signatures", async () => {
  const fixtures = [
    ["image/jpeg", [0xff, 0xd8, 0xff, ...Array(9).fill(0)]],
    ["image/png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array(4).fill(0)]],
    ["image/webp", [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]],
    ["image/gif", [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, ...Array(6).fill(0)]],
  ];
  for (const [mime, bytes] of fixtures) {
    assert.equal(await isSafeRasterImage(fakeFile(mime, bytes), 1024), true, mime);
  }
});

test("rejects SVG, spoofed MIME, malformed and oversized files", async () => {
  assert.equal(await isSafeRasterImage(fakeFile("image/svg+xml", [...Array(12).fill(0)]), 1024), false);
  assert.equal(await isSafeRasterImage(fakeFile("image/png", [...Array(12).fill(0)]), 1024), false);
  assert.equal(await isSafeRasterImage(fakeFile("image/png", [0x89, 0x50]), 1024), false);
  assert.equal(await isSafeRasterImage(fakeFile("image/png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array(4).fill(0)]), 8), false);
});

test("uses safe canonical extensions", () => {
  assert.equal(safeRasterExtension({ type: "image/jpeg" }), "jpg");
  assert.equal(safeRasterExtension({ type: "image/svg+xml" }), null);
});
