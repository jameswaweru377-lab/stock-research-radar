import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TrackRecordCards } from "./track-record-cards";
import { trackRecord, verdictLabels } from "../lib/track-record";

it("renders every card with a run button, a frequency tag and no glow before any run starts", () => {
  const html = renderToStaticMarkup(<TrackRecordCards rows={trackRecord} labels={verdictLabels} />);
  expect((html.match(/class="run-btn"/g) ?? []).length).toBe(trackRecord.length);
  expect(html).toContain("Weekly");
  expect(html).toContain("Monthly");
  expect(html).not.toContain("data-running");
  expect(html).not.toContain("Running now");
});
