// CMS の本文(Tiptap の JSON)を HTML にする。
// 出力は set:html で埋め込むので、文字と属性は必ずここでエスケープする。
// cms-admin の本文を表示する共通実装。lognote-astro / bodycare-yumin-astro など、全サイトで共有する。

type Mark = { type: string; attrs?: Record<string, unknown> };
type Node = {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: Mark[];
  content?: Node[];
};

type Context = { mediaBaseUrl: string | undefined; headingCount: number };

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ESCAPES[char]);

const MARK_TAGS: Record<string, string> = { bold: "strong", italic: "em", strike: "s", underline: "u", code: "code" };

// javascript: などのリンクは作らない
const SAFE_HREF = /^(https?:|mailto:|tel:|\/|#)/i;

// 埋め込みは YouTube だけを許す
const YOUTUBE_HOSTS = new Set(["www.youtube.com", "youtube.com", "www.youtube-nocookie.com", "youtu.be"]);

function youtubeEmbedUrl(src: unknown): string | null {
  if (typeof src !== "string") return null;
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !YOUTUBE_HOSTS.has(url.hostname)) return null;
  let id: string | null = null;
  if (url.hostname === "youtu.be") id = url.pathname.slice(1);
  else if (url.pathname === "/watch") id = url.searchParams.get("v");
  else if (url.pathname.startsWith("/embed/")) id = url.pathname.slice("/embed/".length);
  if (!id || !/^[\w-]{6,20}$/.test(id)) return null;
  return `https://www.youtube-nocookie.com/embed/${id}`;
}

const spanAttr = (value: unknown, name: string) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 1 && n <= 100 ? ` ${name}="${n}"` : "";
};

function renderText(node: Node): string {
  return (node.marks ?? []).reduce((html, mark) => {
    if (mark.type === "link") {
      const href = mark.attrs?.href;
      if (typeof href !== "string" || !SAFE_HREF.test(href)) return html;
      return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer nofollow">${html}</a>`;
    }
    const tag = MARK_TAGS[mark.type];
    return tag ? `<${tag}>${html}</${tag}>` : html;
  }, escapeHtml(node.text ?? ""));
}

function renderNode(node: Node, ctx: Context): string {
  const children = () => (node.content ?? []).map((child) => renderNode(child, ctx)).join("");

  switch (node.type) {
    case "text":
      return renderText(node);
    case "paragraph":
      // 空の段落は、エディタと同じく1行分の空きにする
      return `<p>${children() || "<br>"}</p>`;
    case "heading": {
      // h1 はページのタイトルだけにする
      const level = Math.min(Math.max(Number(node.attrs?.level) || 2, 2), 6);
      // 目次(TableOfContents)が見出しを辿れるように ID を付ける
      ctx.headingCount += 1;
      return `<h${level} id="heading-${ctx.headingCount}">${children()}</h${level}>`;
    }
    case "bulletList":
      return `<ul>${children()}</ul>`;
    case "orderedList": {
      const start = Number(node.attrs?.start) || 1;
      return `<ol${start === 1 ? "" : ` start="${start}"`}>${children()}</ol>`;
    }
    case "listItem":
      return `<li>${children()}</li>`;
    case "blockquote":
      return `<blockquote>${children()}</blockquote>`;
    case "codeBlock": {
      const language = typeof node.attrs?.language === "string" ? node.attrs.language : "";
      const cls = /^[\w+#-]{1,30}$/.test(language) ? ` class="language-${language}"` : "";
      return `<pre><code${cls}>${children()}</code></pre>`;
    }
    case "table":
      // 幅の狭い画面では横にスクロールさせる
      return `<div class="table-wrap"><table><tbody>${children()}</tbody></table></div>`;
    case "tableRow":
      return `<tr>${children()}</tr>`;
    case "tableHeader":
      return `<th${spanAttr(node.attrs?.colspan, "colspan")}${spanAttr(node.attrs?.rowspan, "rowspan")}>${children()}</th>`;
    case "tableCell":
      return `<td${spanAttr(node.attrs?.colspan, "colspan")}${spanAttr(node.attrs?.rowspan, "rowspan")}>${children()}</td>`;
    case "youtube": {
      const src = youtubeEmbedUrl(node.attrs?.src);
      if (!src) return "";
      return `<div class="video-embed"><iframe src="${escapeHtml(src)}" title="YouTube video" loading="lazy" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
    }
    case "hardBreak":
      return "<br>";
    case "horizontalRule":
      return "<hr>";
    case "mediaImage": {
      const key = node.attrs?.mediaKey;
      if (!ctx.mediaBaseUrl || typeof key !== "string" || !key) return "";
      const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt : "";
      return `<img src="${escapeHtml(`${ctx.mediaBaseUrl}/${key}`)}" alt="${escapeHtml(alt)}" loading="lazy">`;
    }
    default:
      return children();
  }
}

export function renderRichText(content: unknown, mediaBaseUrl: string | undefined): string {
  if (!content || typeof content !== "object" || !("type" in content)) return "";
  return renderNode(content as Node, { mediaBaseUrl, headingCount: 0 });
}

function toPlainText(node: Node): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return " ";
  const children = node.content ?? [];
  // 段落の中の文字はそのままつなぎ、段落どうしは空白で区切る
  const separator = children.some((child) => child.type === "text") ? "" : " ";
  return children.map(toPlainText).join(separator);
}

// meta description 用に、本文の冒頭を文字だけで取り出す
export function excerptFromRichText(content: unknown, maxLength = 120): string {
  if (!content || typeof content !== "object" || !("type" in content)) return "";
  // 絵文字などが途中で切れないように、文字単位で数える
  const chars = Array.from(toPlainText(content as Node).replace(/\s+/g, " ").trim());
  return chars.length > maxLength ? `${chars.slice(0, maxLength - 1).join("")}…` : chars.join("");
}
