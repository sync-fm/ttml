import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import { Player, type PlayerOptions } from "./Player";
import {
	type TimingType,
	type TTMLAgent,
	type TTMLJSON,
	type TTMLLyricLine,
	type TTMLLyricWord,
	type TTMLMetadata,
	TTMLMetadataSchema,
	type TTMLPart,
	TTMLPartSchema,
	type XMLNode,
} from "./types";
import { formatLrcTime, parseTime } from "./utils";

export class TTML {
	private metadata: TTMLMetadata;
	private parts: TTMLPart[];

	constructor(metadata: TTMLMetadata, parts: TTMLPart[]) {
		this.metadata = TTMLMetadataSchema.parse(metadata);
		this.parts = TTMLPartSchema.array().parse(parts);
	}

	/**
	 * Parse a timestamp string into seconds.
	 * @param timeStr The timestamp string (e.g. "00:01.000").
	 * @returns The time in seconds.
	 */
	public static TS(timeStr: string): number {
		return parseTime(timeStr);
	} /**
	 * Parse a TTML string into a TTML object.
	 * @param xmlData The TTML XML string.
	 * @returns A new TTML object.
	 */
	public static fromString(xmlData: string): TTML {
		// Sanitize XML: replace escaped quotes which might be present in some TTML files
		const cleanXml = xmlData.replace(/\\"/g, '"');

		const parser = new XMLParser({
			ignoreAttributes: false,
			attributeNamePrefix: "@_",
			trimValues: false,
			preserveOrder: true,
			parseTagValue: false,
		});
		const parsed = parser.parse(cleanXml) as XMLNode[];

		const findChild = (
			nodes: XMLNode[],
			tagName: string,
		): XMLNode | undefined => {
			return nodes.find((n) => Object.hasOwn(n, tagName));
		};

		const findAllChildren = (nodes: XMLNode[], tagName: string): XMLNode[] => {
			return nodes.filter((n) => Object.hasOwn(n, tagName));
		};

		const getChildren = (node: XMLNode, tagName: string): XMLNode[] => {
			const children = node[tagName];
			if (Array.isArray(children)) {
				return children as XMLNode[];
			}
			return [];
		};

		const getText = (node: XMLNode): string => {
			const text = node["#text"];
			if (typeof text === "string") return text;
			if (typeof text === "number") return String(text);
			return "";
		};

		const getAttr = (node: XMLNode, attrName: string): string | undefined => {
			return node[":@"]?.[attrName];
		};

		const metadata: TTMLMetadata = {
			agents: [],
			songwriters: [],
			duration: 0,
		};

		const ttNode = findChild(parsed, "tt");
		if (!ttNode) {
			throw new Error("Invalid TTML: missing <tt> tag");
		}
		const language = getAttr(ttNode, "@_xml:lang");

		const ttChildren = getChildren(ttNode, "tt");

		// Parse Metadata
		const headNode = findChild(ttChildren, "head");
		const metadataNode = headNode
			? findChild(getChildren(headNode, "head"), "metadata")
			: null;
		const agents: TTMLAgent[] = [];
		const songwriters: string[] = [];
		let leadingSilence: number | undefined;

		if (metadataNode) {
			const metadataChildren = getChildren(metadataNode, "metadata");
			const agentNodes = findAllChildren(metadataChildren, "ttm:agent");
			for (const agentWrapper of agentNodes) {
				// agentWrapper is { "ttm:agent": [children], ":@": attributes }
				agents.push({
					id: getAttr(agentWrapper, "@_xml:id") || "",
					type: getAttr(agentWrapper, "@_type") || "",
					name: getAttr(agentWrapper, "@_name"),
				});
			}

			const itunesMetaWrapper = findChild(metadataChildren, "iTunesMetadata");
			if (itunesMetaWrapper) {
				const lsStr = getAttr(itunesMetaWrapper, "@_leadingSilence");
				if (lsStr) {
					leadingSilence = Number.parseFloat(lsStr);
				}

				const itunesChildren = getChildren(itunesMetaWrapper, "iTunesMetadata");
				const songwritersWrapper = findChild(itunesChildren, "songwriters");
				if (songwritersWrapper) {
					const swChildren = getChildren(songwritersWrapper, "songwriters");
					const swNodes = findAllChildren(swChildren, "songwriter");
					for (const sw of swNodes) {
						// sw is { "songwriter": [ { "#text": "Name" } ] }
						const swContent = getChildren(sw, "songwriter");
						const textNode = swContent[0];
						if (textNode) {
							const text = getText(textNode);
							if (text) songwriters.push(text);
						}
					}
				}
			}
		}

		const bodyNode = findChild(ttChildren, "body");
		const durationStr = bodyNode ? getAttr(bodyNode, "@_dur") : null;
		const duration = durationStr ? parseTime(durationStr) : 0;

		metadata.agents = agents;
		metadata.songwriters = songwriters;
		metadata.duration = duration;
		metadata.leadingSilence = leadingSilence;
		metadata.language = language;

		// Parse Body/Parts
		const parts: TTMLPart[] = [];

		if (bodyNode) {
			const bodyChildren = getChildren(bodyNode, "body");
			const divNodes = findAllChildren(bodyChildren, "div");

			for (const divWrapper of divNodes) {
				const divChildren = getChildren(divWrapper, "div");
				const partName = getAttr(divWrapper, "@_itunes:songPart") || "Unknown";
				const partStart = parseTime(getAttr(divWrapper, "@_begin") || "0");
				const partEnd = parseTime(getAttr(divWrapper, "@_end") || "0");
				const lines: TTMLLyricLine[] = [];

				const pNodes = findAllChildren(divChildren, "p");
				for (const pWrapper of pNodes) {
					const pChildren = getChildren(pWrapper, "p");
					const lineStart = parseTime(getAttr(pWrapper, "@_begin") || "0");
					const lineEnd = parseTime(getAttr(pWrapper, "@_end") || "0");
					const agentId = getAttr(pWrapper, "@_ttm:agent");
					const key = getAttr(pWrapper, "@_itunes:key");
					const words: TTMLLyricWord[] = [];
					let lineText = "";

					// Iterate over pChildren to preserve order of text and spans
					for (const child of pChildren) {
						const textContent = getText(child);
						if (textContent) {
							lineText += textContent;
						} else if (Object.hasOwn(child, "span")) {
							const spanWrapper = child;
							const spanChildren = getChildren(spanWrapper, "span");
							const wordStart = parseTime(
								getAttr(spanWrapper, "@_begin") || "0",
							);
							const wordEnd = parseTime(getAttr(spanWrapper, "@_end") || "0");

							// Text content of span is inside spanChildren
							let text = "";
							if (spanChildren.length > 0 && spanChildren[0]) {
								text = getText(spanChildren[0]);
							}

							words.push({
								text,
								startTime: wordStart,
								endTime: wordEnd,
							});
							lineText += text;
						}
					}

					// If no words were added (e.g. no spans), but we have lineText
					if (words.length === 0 && lineText.length > 0) {
						words.push({
							text: lineText,
							startTime: lineStart,
							endTime: lineEnd,
						});
					}

					lines.push({
						words,
						text: lineText,
						startTime: lineStart,
						endTime: lineEnd,
						agentId,
						key,
					});
				}

				parts.push({
					name: partName,
					startTime: partStart,
					endTime: partEnd,
					lines,
				});
			}
		}

		return new TTML(metadata, parts);
	}

	/**
	 * Create a new TTML object from a JSON object.
	 * @param json The JSON object.
	 * @returns A new TTML object.
	 */
	public static fromJSON(json: unknown): TTML {
		const schema = z.object({
			metadata: TTMLMetadataSchema,
			parts: z.array(TTMLPartSchema),
		});
		const parsed = schema.parse(json);
		return new TTML(parsed.metadata, parsed.parts);
	}

	/**
	 * Convert the TTML object to a JSON object.
	 * @returns The JSON object.
	 */
	public toJSON(): TTMLJSON {
		return {
			metadata: this.metadata,
			parts: this.parts,
		};
	}

	/**
	 * Get the duration of the song in seconds.
	 * @returns The duration in seconds.
	 */
	public getDuration(): number {
		return this.metadata.duration;
	}

	/**
	 * Get the language of the lyrics.
	 * @returns The language code (e.g. "en").
	 */
	public getLanguage(): string | undefined {
		return this.metadata.language;
	}

	/**
	 * Get the leading silence in seconds.
	 * @returns The leading silence in seconds.
	 */
	public getLeadingSilence(): number | undefined {
		return this.metadata.leadingSilence;
	}

	/**
	 * Get the songwriters/credits.
	 * @returns An array of songwriter names.
	 */
	public getCredits(): string[] {
		return this.metadata.songwriters;
	}

	/**
	 * Get the agents (singers/groups) defined in the metadata.
	 * @returns An array of TTMLAgent objects.
	 */
	public getAgents(): TTMLAgent[] {
		return this.metadata.agents;
	}

	/**
	 * Get all parts of the song.
	 * @returns An array of TTMLPart objects.
	 */
	public getParts(): TTMLPart[] {
		return this.parts;
	}

	/**
	 * Get a specific part by name.
	 * @param name The name of the part (e.g. "Verse", "Chorus").
	 * @returns The TTMLPart object or undefined if not found.
	 */
	public getPart(name: string): TTMLPart | undefined {
		return this.parts.find((p) => p.name === name);
	}

	/**
	 * Determine the timing type of the lyrics.
	 * @returns "word", "line", or "none".
	 */
	public getTiming(): TimingType {
		// Check if we have word-level timing
		let hasWordTiming = false;
		for (const part of this.parts) {
			for (const line of part.lines) {
				if (line.words.length > 1) {
					// Check if words have distinct timestamps
					const firstWord = line.words[0];
					if (firstWord) {
						const firstWordStart = firstWord.startTime;
						for (let i = 1; i < line.words.length; i++) {
							const word = line.words[i];
							if (word && word.startTime !== firstWordStart) {
								hasWordTiming = true;
								break;
							}
						}
					}
				}
				if (hasWordTiming) break;
			}
			if (hasWordTiming) break;
		}
		if (hasWordTiming) return "word";

		// Check if we have line-level timing
		let hasLineTiming = false;
		for (const part of this.parts) {
			if (part.startTime > 0 || part.endTime > 0) {
				hasLineTiming = true;
				break;
			}
			for (const line of part.lines) {
				if (line.startTime > 0 || line.endTime > 0) {
					hasLineTiming = true;
					break;
				}
			}
			if (hasLineTiming) break;
		}

		if (hasLineTiming) {
			return "line";
		}

		return "none";
	}

	/**
	 * Get the lyric line active at a specific time.
	 * Alias for getLineAt.
	 * @param time The time in seconds.
	 * @returns The TTMLLyricLine object or undefined.
	 */
	public getAt(time: number): TTMLLyricLine | undefined {
		return this.getLineAt(time);
	}

	/**
	 * Get the lyric line active at a specific time.
	 * @param time The time in seconds.
	 * @returns The TTMLLyricLine object or undefined.
	 */
	public getLineAt(time: number): TTMLLyricLine | undefined {
		for (const part of this.parts) {
			if (time >= part.startTime && time <= part.endTime) {
				for (const line of part.lines) {
					if (time >= line.startTime && time <= line.endTime) {
						return line;
					}
				}
			}
		}
		return undefined;
	}

	/**
	 * Get the word active at a specific time.
	 * @param time The time in seconds.
	 * @returns The TTMLLyricWord object or undefined.
	 */
	public getWordAt(time: number): TTMLLyricWord | undefined {
		const line = this.getLineAt(time);
		if (line) {
			for (const word of line.words) {
				if (time >= word.startTime && time <= word.endTime) {
					return word;
				}
			}
		}
		return undefined;
	}

	/**
	 * Convert the lyrics to Markdown format.
	 * @returns A string in Markdown format.
	 */
	public toMarkdown(): string {
		let md = "";
		for (const part of this.parts) {
			md += `### ${part.name}\n\n`;
			for (const line of part.lines) {
				md += `${line.text}\n`;
			}
			md += "\n";
		}
		return md;
	}

	/**
	 * Convert the lyrics to LRC format.
	 * @returns A string in LRC format.
	 */
	public toLRC(): string {
		let lrc = "";
		// Flatten lines from all parts and sort by start time
		const allLines = this.parts
			.flatMap((p) => p.lines)
			.sort((a, b) => a.startTime - b.startTime);

		for (const line of allLines) {
			lrc += `[${formatLrcTime(line.startTime)}] ${line.text}\n`;
		}
		return lrc;
	}

	/**
	 * Convert the timing of the lyrics to a different type.
	 * @param target The target timing type ("word", "line", "none").
	 * @returns A new TTML object with the converted timing.
	 */
	public convertTiming(target: TimingType): TTML {
		if (target === "word") {
			// Cannot upgrade to word timing if we don't have it, so return a clone
			return new TTML(
				JSON.parse(JSON.stringify(this.metadata)),
				JSON.parse(JSON.stringify(this.parts)),
			);
		}

		const newParts = JSON.parse(JSON.stringify(this.parts)) as TTMLPart[];

		if (target === "line") {
			// Sync word timings to line timings
			for (const part of newParts) {
				for (const line of part.lines) {
					for (const word of line.words) {
						word.startTime = line.startTime;
						word.endTime = line.endTime;
					}
				}
			}
		} else if (target === "none") {
			// Remove all timings
			for (const part of newParts) {
				part.startTime = 0;
				part.endTime = 0;
				for (const line of part.lines) {
					line.startTime = 0;
					line.endTime = 0;
					for (const word of line.words) {
						word.startTime = 0;
						word.endTime = 0;
					}
				}
			}
		}

		return new TTML(this.metadata, newParts);
	}

	/**
	 * Create a player instance for these lyrics.
	 * @param options Player options.
	 * @returns A new Player instance.
	 */
	public createPlayer(options?: PlayerOptions): Player {
		return new Player(this, options);
	}
}
