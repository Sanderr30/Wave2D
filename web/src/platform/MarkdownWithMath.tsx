import { useLayoutEffect, useRef } from "react";
import DOMPurify from "dompurify";
import katex from "katex";
import { Marked, type TokenizerAndRendererExtension } from "marked";
import { mathOptions, validFormula } from "./MathBlock";

const displayMath = /^(?:\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\])/;
const parenthesizedMath = /^\\\(((?:\\(?!\))[\s\S]|[^\\])*?)\\\)/;
const dollarMath = /^\$(?![\s$])((?:\\[^\n]|[^\\$\n])+?)(?<!\s)\$(?![\d$])/;

const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function mathAtStart(src: string) {
  const display = displayMath.exec(src);
  const match = display ?? parenthesizedMath.exec(src) ?? dollarMath.exec(src);
  if (!match) return;
  return {
    raw: match[0],
    latex: match[1] ?? match[2],
    display: Boolean(display),
  };
}

// Titles and answer options are literal text except for delimited math.
function* inlineParts(text: string) {
  let start = 0;
  for (const found of text.matchAll(/\$|\\[([]/g)) {
    const index = found.index;
    if (index < start || text[index - 1] === "\\") continue;
    const token = mathAtStart(text.slice(index));
    if (!token) continue;
    if (index > start) yield text.slice(start, index);
    yield token;
    start = index + token.raw.length;
  }
  if (start < text.length) yield text.slice(start);
}

export function validInlineMath(text: string) {
  for (const part of inlineParts(text)) {
    if (typeof part !== "string" && !validFormula(part.latex)) return false;
  }
  return true;
}

export function InlineMath({ text }: { text?: string }) {
  if (!text || !/[$\\]/.test(text)) return text;
  return (
    <>
      {Array.from(inlineParts(text), (part, i) =>
        typeof part === "string" ? (
          part
        ) : (
          <span
            className="inline-formula"
            key={i}
            dangerouslySetInnerHTML={{
              __html: katex.renderToString(part.latex, mathOptions),
            }}
          />
        ),
      )}
    </>
  );
}

const mathInline: TokenizerAndRendererExtension = {
  name: "inlineMath",
  level: "inline",
  start: (src) => src.search(/\$|\\[([]/),
  tokenizer(src) {
    const token = mathAtStart(src);
    if (token) return { type: "inlineMath", ...token };
  },
  renderer(token) {
    const mode = token.display ? "display" : "inline";
    return (
      '<span data-markdown-math="' +
      mode +
      '">' +
      escapeText(token.latex) +
      "</span>"
    );
  },
};

const mathBlock: TokenizerAndRendererExtension = {
  name: "displayMath",
  level: "block",
  start: (src) => src.search(/^[ ]{0,3}(?:\$\$|\\\[)/m),
  tokenizer(src) {
    const indent = /^ {0,3}/.exec(src)![0].length;
    const match = displayMath.exec(src.slice(indent));
    if (!match) return;
    const end = /^[ \t]*(?:\n|$)/.exec(src.slice(indent + match[0].length));
    if (!end) return;
    return {
      type: "displayMath",
      raw: src.slice(0, indent) + match[0] + end[0],
      latex: match[1] ?? match[2],
    };
  },
  renderer(token) {
    return (
      '<div data-markdown-math="display">' + escapeText(token.latex) + "</div>"
    );
  },
};

const markdown = new Marked({
  breaks: true,
  extensions: [mathInline, mathBlock],
  renderer: {
    html: (token) => escapeText(token.raw),
    image: (token) => escapeText(token.text),
  },
});

export function validMarkdownMath(text: string) {
  if (!/[$\\]/.test(text)) return true;
  let valid = true;
  markdown.walkTokens(markdown.lexer(text), (token) => {
    if (
      (token.type === "inlineMath" || token.type === "displayMath") &&
      !validFormula(token.latex)
    )
      valid = false;
  });
  return valid;
}

export function MarkdownWithMath({ text }: { text: string }) {
  const content = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!content.current) return;
    const html = markdown.parse(text, { async: false });
    const fragment = DOMPurify.sanitize(html, {
      RETURN_DOM_FRAGMENT: true,
      USE_PROFILES: { html: true },
    });
    // If sanitization cannot produce a fragment, display the new source as plain text.
    if (!fragment) {
      content.current.textContent = text;
      return;
    }
    for (const formula of fragment.querySelectorAll<HTMLElement>(
      "[data-markdown-math]",
    )) {
      katex.render(formula.textContent ?? "", formula, {
        ...mathOptions,
        displayMode: formula.dataset.markdownMath === "display",
        maxSize: 20,
      });
    }
    content.current.replaceChildren(fragment);
  }, [text]);

  return <div ref={content} className="markdown-with-math" />;
}
