// Server-only: sanitize-html brings htmlparser2 and postcss with it.
import "server-only";
import sanitizeHtml, { type IOptions, type Transformer } from "sanitize-html";

/**
 * The HTML of a big event's info page (Stage 4 C3): what the admin's
 * `DescriptionBlockEditor` writes, reduced to one allowlist. Used on save
 * (admin) and on read (the participant view). It lives here, not in
 * `@repo/editor/sanitize`, because `@repo/editor` depends on this package
 * and the api app, which serves the view, does not depend on the editor.
 */

const LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);
const WEB_PROTOCOLS = new Set(["http:", "https:"]);
const MEDIA_PROTOCOLS = new Set(["https:"]);
const MEDIA_TAGS = new Set(["img", "video", "audio"]);
/**
 * What `DescriptionBlockEditor` writes on a media `<figure>`: it rebuilds a
 * media block from these when the page is opened again (ruling R7). Their
 * values stay text, never followed or shown, so they are inert.
 */
const FIGURE_DATA_ATTRIBUTES = [
  "data-media-kind",
  "data-url",
  "data-file-id",
  "data-file-name",
  "data-mime-type",
  "data-alt",
  "data-caption",
];

/**
 * htmlparser2's parse is quadratic in nesting depth, so markup with more tag
 * starts than this is not parsed at all (as in `@repo/editor/sanitize`). No
 * page the editor writes comes near.
 */
const MAX_TAG_STARTS = 10_000;

/** The value when it is an absolute URL with one of `protocols`. */
function withProtocol(
  value: string | undefined,
  protocols: Set<string>
): string | undefined {
  if (!value) {
    return;
  }
  try {
    return protocols.has(new URL(value).protocol) ? value : undefined;
  } catch {
    // Relative or not a URL.
    return;
  }
}

/**
 * `value` when it is a link C3 allows (http(s), mailto, tel), else null: the
 * rule for the view's links blocks too, since a page uses them as an `href`
 * (ruling R11).
 */
export function safeLinkUrl(value: string | null | undefined): string | null {
  return withProtocol(value?.trim(), LINK_PROTOCOLS) ?? null;
}

/** `value` when it is an http(s) URL, else null: maps links (ruling R11). */
export function safeWebUrl(value: string | null | undefined): string | null {
  return withProtocol(value?.trim(), WEB_PROTOCOLS) ?? null;
}

/**
 * Keeps `attribute` only when it is a URL with one of `protocols`; the other
 * attributes stay, in the order written (the allowlist filters them next).
 */
const keepUrl =
  (attribute: "href" | "src", protocols: Set<string>): Transformer =>
  (tagName, attribs) => ({
    attribs: Object.fromEntries(
      Object.entries(attribs).filter(
        ([name, value]) =>
          name !== attribute || withProtocol(value, protocols) !== undefined
      )
    ),
    tagName,
  });

const keepSrc = keepUrl("src", MEDIA_PROTOCOLS);

const OPTIONS: IOptions = {
  allowedAttributes: {
    a: ["href", "title"],
    figure: FIGURE_DATA_ATTRIBUTES,
    audio: ["src", "controls", "title"],
    img: ["src", "alt", "title"],
    video: ["src", "controls", "title"],
  },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowedSchemesByTag: {
    audio: ["https"],
    img: ["https"],
    video: ["https"],
  },
  allowProtocolRelative: false,
  allowedTags: [
    "p",
    "h3",
    "ul",
    "ol",
    "li",
    "strong",
    "em",
    "br",
    "a",
    "figure",
    "figcaption",
    "img",
    "video",
    "audio",
  ],
  disallowedTagsMode: "discard",
  // Media without a safe source go, with any fallback inside them.
  exclusiveFilter: (frame) => MEDIA_TAGS.has(frame.tag) && !frame.attribs.src,
  nestingLimit: 100,
  transformTags: {
    a: keepUrl("href", LINK_PROTOCOLS),
    audio: keepSrc,
    img: keepSrc,
    video: keepSrc,
  },
};

function hasMoreTagsThan(html: string, limit: number): boolean {
  let count = 0;
  for (let at = html.indexOf("<"); at !== -1; at = html.indexOf("<", at + 1)) {
    count += 1;
    if (count > limit) {
      return true;
    }
  }
  return false;
}

/**
 * Info page HTML reduced to C3: the tags `p, h3, ul, ol, li, strong, em, br,
 * a, figure, figcaption, img, video, audio`; links to http(s), mailto and
 * tel; media from https only; no attributes but `href`, `src`, `alt`,
 * `controls` and `title`, plus the editor's own `data-*` attributes on
 * `figure` (`FIGURE_DATA_ATTRIBUTES`). Other tags are unwrapped with their text kept
 * (scripts and styles go with their content). Markup with more than
 * `MAX_TAG_STARTS` tags comes back as one escaped paragraph.
 */
export function sanitizeInfoHtml(html: string): string {
  if (hasMoreTagsThan(html, MAX_TAG_STARTS)) {
    const text = html
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
    return `<p>${text}</p>`;
  }
  return sanitizeHtml(html, OPTIONS);
}
