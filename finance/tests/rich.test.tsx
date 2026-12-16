import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Rich } from "../src/components/Rich";

describe("Rich", () => {
  it("renders lists, bold and paragraphs without raw HTML", () => {
    const html = renderToStaticMarkup(<Rich text={"שורה **חשובה**\n\n- אחד\n- שניים\n1. ראשון\n<img src=x onerror=alert(1)>"} />);
    expect(html).toContain("<b>חשובה</b>");
    expect(html).toContain("<ul><li>אחד</li><li>שניים</li></ul>");
    expect(html).toContain("<ol><li>ראשון</li></ol>");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });
});
