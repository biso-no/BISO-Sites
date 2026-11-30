import { describe, expect, mock, test } from "bun:test";

// The info-page sanitizer starts with `import "server-only"`, which throws
// outside a Next.js server build.
mock.module("server-only", () => ({}));

const { sanitizeInfoHtml } = await import(
  "@repo/shared/big-events/view/info-html"
);
const {
  descriptionBlocksToHtml,
  htmlToDescriptionBlocks,
  newBlock,
  newMediaBlock,
} = await import("./description-blocks");

type Block = ReturnType<typeof htmlToDescriptionBlocks>[number];

/** Blocks without their ids, which are made fresh on every parse. */
const withoutIds = (blocks: Block[]) =>
  blocks.map(({ id: _id, ...rest }) => rest);

describe("a big event info page saved through sanitizeInfoHtml (ruling R7)", () => {
  test("reopens in the editor with its media blocks intact", () => {
    const blocks: Block[] = [
      newBlock("h", "Packing & travel"),
      newBlock("p", `Bring "warm" clothes, it's cold`),
      newBlock("l", "Skis"),
      newMediaBlock({
        alt: 'Board & students "outside"',
        caption: "Welcome <everyone>",
        fileId: "image-1",
        fileName: "map.jpg",
        mediaKind: "image",
        mimeType: "image/jpeg",
        url: "https://cdn.example/map.jpg?x=1&y=2",
      }),
      newMediaBlock({
        alt: "",
        caption: "Last year's trip",
        fileId: "video-1",
        fileName: "trip.mp4",
        mediaKind: "video",
        mimeType: "video/mp4",
        url: "https://cdn.example/trip.mp4",
      }),
      newMediaBlock({
        alt: "",
        caption: "",
        fileId: "file-1",
        fileName: "house rules.pdf",
        mediaKind: "file",
        mimeType: "application/pdf",
        url: "https://cdn.example/rules.pdf",
      }),
      newMediaBlock({
        alt: "",
        caption: "",
        fileId: "audio-1",
        fileName: "song.mp3",
        mediaKind: "audio",
        mimeType: "audio/mpeg",
        url: "https://cdn.example/song.mp3",
      }),
    ];
    const saved = sanitizeInfoHtml(descriptionBlocksToHtml(blocks));

    expect(withoutIds(htmlToDescriptionBlocks(saved))).toEqual(
      withoutIds(blocks)
    );
    // Saving again changes nothing.
    expect(sanitizeInfoHtml(saved)).toBe(saved);
  });
});
