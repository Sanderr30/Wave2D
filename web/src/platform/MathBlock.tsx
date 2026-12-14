import { useMemo } from "react";
import katex from "katex";

export const mathOptions = {
  output: "htmlAndMathml",
  throwOnError: false,
  trust: false,
  strict: "error",
  maxExpand: 1000,
  maxSize: 20,
} as const;

/** Only KaTeX generates markup; external HTML is never accepted. */
export function MathBlock({ value }: { value: string }) {
  const html = useMemo(
    () => katex.renderToString(value, mathOptions),
    [value],
  );
  return <div className="formula" dangerouslySetInnerHTML={{ __html: html }} />;
}
