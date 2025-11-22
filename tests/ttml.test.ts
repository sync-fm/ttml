import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TTML } from "../src/TTML";

const testDataDir = join(process.cwd(), "test_data");

describe("TTML", () => {
	test("parses word timing correctly", () => {
		const xml = readFileSync(join(testDataDir, "timing_word.ttml"), "utf-8");
		const ttml = TTML.fromString(xml);

		expect(ttml.getTiming()).toBe("word");
		expect(ttml.getDuration()).toBeGreaterThan(0);
		expect(ttml.getParts().length).toBeGreaterThan(0);

		const firstPart = ttml.getParts()[0];
		if (!firstPart) throw new Error("No parts found");
		expect(firstPart.lines.length).toBeGreaterThan(0);
		expect(firstPart.lines[0]?.words.length).toBeGreaterThan(0);
	});

	test("parses line timing correctly", () => {
		const xml = readFileSync(join(testDataDir, "timing_line.ttml"), "utf-8");
		const ttml = TTML.fromString(xml);
		expect(ttml.getTiming()).toBe("line");

		const firstPart = ttml.getParts()[0];
		if (!firstPart) throw new Error("No parts found");
		expect(firstPart.lines.length).toBeGreaterThan(0);
		// Should have words (the full line as one word)
		expect(firstPart.lines[0]?.words.length).toBe(1);
	});

	test("parses none timing correctly", () => {
		const xml = readFileSync(join(testDataDir, "timing_none.ttml"), "utf-8");
		const ttml = TTML.fromString(xml);
		expect(ttml.getTiming()).toBe("none");

		const firstPart = ttml.getParts()[0];
		if (!firstPart) throw new Error("No parts found");
		expect(firstPart.lines.length).toBeGreaterThan(0);
		// Timestamps should be 0
		expect(firstPart.lines[0]?.startTime).toBe(0);
	});

	test("parses metadata correctly", () => {
		const xml = readFileSync(join(testDataDir, "timing_word.ttml"), "utf-8");
		const ttml = TTML.fromString(xml);

		expect(ttml.getLanguage()).toBe("en");
		expect(ttml.getLeadingSilence()).toBe(0.02);
		expect(ttml.getCredits()).toContain("Amy Lee");
	});

	test("converts to LRC", () => {
		const xml = readFileSync(join(testDataDir, "timing_word.ttml"), "utf-8");
		const ttml = TTML.fromString(xml);
		const lrc = ttml.toLRC();
		expect(lrc).toContain("[00:30.34]");
		expect(lrc).toContain("i've been climbing up the walls");
	});

	test("converts to Markdown", () => {
		const xml = readFileSync(join(testDataDir, "timing_word.ttml"), "utf-8");
		const ttml = TTML.fromString(xml);
		const md = ttml.toMarkdown();
		expect(md).toContain("### Verse");
		expect(md).toContain("i've been climbing up the walls");
	});

	test("converts timing", () => {
		const xml = readFileSync(join(testDataDir, "timing_word.ttml"), "utf-8");
		const ttml = TTML.fromString(xml);

		const lineTimed = ttml.convertTiming("line");

		const part = lineTimed.getParts()[0];
		if (!part) throw new Error("No parts found");
		const line = part.lines[0];
		if (!line) throw new Error("No lines found");

		expect(line.words[0]?.startTime).toBe(line.startTime);
		expect(line.words[line.words.length - 1]?.endTime).toBe(line.endTime);
	});

	test("Player basic functionality", async () => {
		const xml = readFileSync(join(testDataDir, "timing_word.ttml"), "utf-8");
		const ttml = TTML.fromString(xml);
		const player = ttml.createPlayer({ updateInterval: 10 });

		let started = false;
		player.on("play", () => {
			started = true;
		});

		player.play();
		expect(started).toBe(true);

		player.pause();
	});
});
