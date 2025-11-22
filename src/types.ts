import { z } from "zod";

export const TTMLAgentSchema = z.object({
	id: z.string(),
	type: z.string(),
	name: z.string().optional(),
});

export const TTMLLyricWordSchema = z.object({
	text: z.string(),
	startTime: z.number(),
	endTime: z.number(),
});

export const TTMLLyricLineSchema = z.object({
	words: z.array(TTMLLyricWordSchema),
	text: z.string(),
	startTime: z.number(),
	endTime: z.number(),
	agentId: z.string().optional(),
	key: z.string().optional(),
});

export const TTMLPartSchema = z.object({
	name: z.string(),
	startTime: z.number(),
	endTime: z.number(),
	lines: z.array(TTMLLyricLineSchema),
});

export const TTMLMetadataSchema = z
	.object({
		agents: z.array(TTMLAgentSchema),
		songwriters: z.array(z.string()),
		duration: z.number(),
		leadingSilence: z.number().optional(),
		language: z.string().optional(),
	})
	.loose();
export type TTMLAgent = z.infer<typeof TTMLAgentSchema>;
export type TTMLLyricWord = z.infer<typeof TTMLLyricWordSchema>;
export type TTMLLyricLine = z.infer<typeof TTMLLyricLineSchema>;
export type TTMLPart = z.infer<typeof TTMLPartSchema>;
export type TTMLMetadata = z.infer<typeof TTMLMetadataSchema>;

export interface TTMLCredit {
	name: string;
	role?: string;
}

// XML Parser Types
export interface XMLNode {
	[key: string]: unknown;
	":@"?: Record<string, string>;
}

export interface TTMLJSON {
	metadata: TTMLMetadata;
	parts: TTMLPart[];
}

export type TimingType = "line" | "word" | "none";
