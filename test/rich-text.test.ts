import { test } from "node:test";
import assert from "node:assert/strict";
import { renderRichText } from "../src/rich-text.ts";

const doc = (...content: unknown[]) => ({ type: "doc", content });

test("表を横スクロール用のラッパーで包む", () => {
  const html = renderRichText(
    doc({
      type: "table",
      content: [
        { type: "tableRow", content: [{ type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "A" }] }] }] },
      ],
    }),
    undefined,
  );
  assert.match(html, /<div class="table-wrap"><table><tbody><tr><th>/);
});

test("YouTube は許可したホストだけ埋め込む", () => {
  const ok = renderRichText(doc({ type: "youtube", attrs: { src: "https://www.youtube.com/watch?v=abcdefghijk" } }), undefined);
  assert.match(ok, /youtube-nocookie\.com\/embed\/abcdefghijk/);
  const ng = renderRichText(doc({ type: "youtube", attrs: { src: "https://evil.example/watch?v=abcdefghijk" } }), undefined);
  assert.equal(ng, "");
});

test("本文の文字はエスケープされる", () => {
  const html = renderRichText(doc({ type: "paragraph", content: [{ type: "text", text: "<script>" }] }), undefined);
  assert.ok(!html.includes("<script>"));
});
