import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { safeLinkUrl, safeWebUrl, sanitizeInfoHtml } = await import(
  "./info-html"
);

/** What the admin's `DescriptionBlockEditor` writes for an info page. */
const EDITOR_HTML = [
  "<h3>Packing</h3>",
  "<p>Bring &amp; pack</p>",
  "<ul><li>Skis</li><li>Charger</li></ul>",
  '<figure data-media-kind="image" data-url="https://cdn.example/map.png" data-file-id="f1" data-file-name="map.png" data-mime-type="image/png" data-alt="Map" data-caption="Venue map">',
  '<img src="https://cdn.example/map.png" alt="Map" />',
  "<figcaption>Venue map</figcaption></figure>",
  '<figure data-media-kind="video"><video controls src="https://cdn.example/v.mp4"></video></figure>',
  '<figure data-media-kind="audio"><audio controls src="https://cdn.example/a.mp3"></audio></figure>',
  '<figure data-media-kind="file"><a href="https://cdn.example/rules.pdf">rules.pdf</a></figure>',
].join("");

describe("sanitizeInfoHtml", () => {
  it("keeps the editor's markup as written, figure data attributes included", () => {
    expect(sanitizeInfoHtml(EDITOR_HTML)).toBe(EDITOR_HTML);
  });

  it("keeps only the editor's data attributes, only on figure, as text", () => {
    expect(
      sanitizeInfoHtml(
        '<figure data-media-kind="image" data-x="1" data-url="javascript:alert(1)" ' +
          'data-caption="&lt;script&gt;alert(1)&lt;/script&gt;" onclick="x()" class="c">' +
          '<img src="https://cdn.example/a.png" alt="A" data-url="x" /></figure>' +
          '<p data-media-kind="image">t</p><a href="https://biso.no" data-url="x">l</a>'
      )
    ).toBe(
      '<figure data-media-kind="image" data-url="javascript:alert(1)" ' +
        'data-caption="&lt;script&gt;alert(1)&lt;/script&gt;">' +
        '<img src="https://cdn.example/a.png" alt="A" /></figure>' +
        '<p>t</p><a href="https://biso.no">l</a>'
    );
  });

  it("keeps the allowed inline tags", () => {
    expect(
      sanitizeInfoHtml(
        "<ol><li><strong>Bold</strong> and <em>soft</em><br>next</li></ol>"
      )
    ).toBe(
      "<ol><li><strong>Bold</strong> and <em>soft</em><br />next</li></ol>"
    );
  });

  it("drops scripts, styles, frames and every other tag", () => {
    expect(
      sanitizeInfoHtml(
        '<script>alert(1)</script><style>p{}</style><iframe src="https://x.example"></iframe>' +
          "<h1>Big</h1><div><span>kept text</span></div><table><tr><td>cell</td></tr></table>"
      )
    ).toBe("Bigkept textcell");
  });

  it("drops attributes outside the allowlist", () => {
    expect(
      sanitizeInfoHtml(
        '<p class="x" style="color:red" onclick="alert(1)">Hi</p>' +
          '<a href="https://biso.no" title="BISO" target="_blank" onmouseover="x()">BISO</a>' +
          '<img src="https://cdn.example/a.png" alt="A" title="T" onerror="alert(1)" width="10" />' +
          '<video src="https://cdn.example/v.mp4" controls autoplay title="Clip" poster="https://cdn.example/p.png"></video>'
      )
    ).toBe(
      "<p>Hi</p>" +
        '<a href="https://biso.no" title="BISO">BISO</a>' +
        '<img src="https://cdn.example/a.png" alt="A" title="T" />' +
        '<video src="https://cdn.example/v.mp4" controls title="Clip"></video>'
    );
  });

  it("links go only to http(s), mailto and tel", () => {
    const links = [
      "https://biso.no/a",
      "http://biso.no/b",
      "mailto:post@biso.no",
      "tel:+4790000000",
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "jav&#x61;script:alert(1)",
      "java\tscript:alert(1)",
      "data:text/html,<b>x</b>",
      "vbscript:x",
      "/relative/path",
      "//evil.example/x",
    ];
    const html = links.map((href) => `<a href="${href}">x</a>`).join("");
    expect(sanitizeInfoHtml(html)).toBe(
      [
        '<a href="https://biso.no/a">x</a>',
        '<a href="http://biso.no/b">x</a>',
        '<a href="mailto:post@biso.no">x</a>',
        '<a href="tel:+4790000000">x</a>',
        ...Array.from({ length: 8 }, () => "<a>x</a>"),
      ].join("")
    );
  });

  it("media load only over https", () => {
    const sources = [
      "https://cdn.example/ok.png",
      "http://cdn.example/plain.png",
      "data:image/png;base64,AAAA",
      "/relative.png",
      "//cdn.example/protocol-relative.png",
      "javascript:alert(1)",
    ];
    const html = sources
      .map((src) => `<p><img src="${src}" alt="a" /></p>`)
      .join("");
    expect(sanitizeInfoHtml(html)).toBe(
      '<p><img src="https://cdn.example/ok.png" alt="a" /></p>' +
        "<p></p>".repeat(5)
    );
    expect(
      sanitizeInfoHtml(
        '<video controls src="http://cdn.example/v.mp4">fallback</video>' +
          '<audio controls src="https://cdn.example/a.mp3"></audio>'
      )
    ).toBe('<audio controls src="https://cdn.example/a.mp3"></audio>');
  });

  it("a second pass changes nothing", () => {
    const once = sanitizeInfoHtml(
      `${EDITOR_HTML}<p>a &lt;b&gt; &quot;c&quot; <a href="https://x.example/?a=1&amp;b=2">q</a></p>`
    );
    expect(sanitizeInfoHtml(once)).toBe(once);
  });

  it("markup with too many tags comes back as escaped text", () => {
    const html = `${"<em>".repeat(10_001)}x`;
    const out = sanitizeInfoHtml(html);
    expect(out.startsWith("<p>&lt;em&gt;&lt;em&gt;")).toBe(true);
    expect(out.endsWith("x</p>")).toBe(true);
    expect(out).not.toContain("<em>");
  });

  it("empty input stays empty", () => {
    expect(sanitizeInfoHtml("")).toBe("");
  });
});

describe("safeLinkUrl and safeWebUrl", () => {
  it("links take http(s), mailto and tel; maps links take http(s) only", () => {
    const values = [
      " https://maps.example/a ",
      "http://maps.example/b",
      "mailto:post@biso.no",
      "tel:+4790000000",
      "javascript:alert(1)",
      "/relative",
      "",
      null,
    ];
    expect(values.map(safeLinkUrl)).toEqual([
      "https://maps.example/a",
      "http://maps.example/b",
      "mailto:post@biso.no",
      "tel:+4790000000",
      null,
      null,
      null,
      null,
    ]);
    expect(values.map(safeWebUrl)).toEqual([
      "https://maps.example/a",
      "http://maps.example/b",
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
  });
});
