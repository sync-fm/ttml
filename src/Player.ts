import type { TTML } from "./TTML";
import type { TTMLLyricLine, TTMLLyricWord } from "./types";

export interface PlayerOptions {
	updateInterval?: number;
}

type PlayerEventMap = {
	start: undefined;
	end: undefined;
	pause: undefined;
	play: undefined;
	lyric: TTMLLyricWord;
	line: TTMLLyricLine;
};

type PlayerEvent = keyof PlayerEventMap;
type EventHandler<K extends PlayerEvent> = (data: PlayerEventMap[K]) => void;

export class Player {
	private ttml: TTML;
	private isPlaying: boolean = false;
	private currentTime: number = 0;
	private playbackSpeed: number = 1;
	private intervalId: ReturnType<typeof setInterval> | null = null;
	private updateInterval: number = 100;
	private handlers: { [K in PlayerEvent]?: EventHandler<K>[] } = {};
	private lastTime: number = 0;

	constructor(ttml: TTML, options?: PlayerOptions) {
		this.ttml = ttml;
		if (options?.updateInterval) {
			this.updateInterval = options.updateInterval;
		}
	}

	public play() {
		if (this.isPlaying) return;
		this.isPlaying = true;
		this.lastTime = Date.now();
		this.intervalId = setInterval(() => this.tick(), this.updateInterval);
		this.emit("play");
	}

	public pause() {
		if (!this.isPlaying) return;
		this.isPlaying = false;
		if (this.intervalId) {
			clearInterval(this.intervalId);
			this.intervalId = null;
		}
		this.emit("pause");
	}

	public skipTo(time: number) {
		this.currentTime = time;
		// Trigger update immediately to show correct lyric
		this.checkLyrics();
	}

	public skipToStart() {
		this.skipTo(0);
	}

	public skipToEnd() {
		this.skipTo(this.ttml.getDuration());
	}

	public setPlaybackSpeed(speed: number) {
		this.playbackSpeed = speed;
	}

	public on<K extends PlayerEvent>(event: K, handler: EventHandler<K>) {
		if (!this.handlers[event]) {
			this.handlers[event] = [];
		}
		(this.handlers[event] as EventHandler<K>[]).push(handler);
		return this;
	}

	private emit<K extends PlayerEvent>(
		event: K,
		...args: PlayerEventMap[K] extends void ? [] : [PlayerEventMap[K]]
	) {
		const handlers = this.handlers[event] as EventHandler<K>[] | undefined;
		if (handlers) {
			const data = args[0] as PlayerEventMap[K];
			for (const handler of handlers) {
				handler(data);
			}
		}
	}
	private tick() {
		const now = Date.now();
		const delta = (now - this.lastTime) / 1000;
		this.lastTime = now;
		this.currentTime += delta * this.playbackSpeed;

		if (this.currentTime >= this.ttml.getDuration()) {
			this.pause();
			this.emit("end");
			return;
		}

		this.checkLyrics();
	}

	private currentLine: TTMLLyricLine | null = null;
	private currentWord: TTMLLyricWord | null = null;

	private checkLyrics() {
		const line = this.ttml.getLineAt(this.currentTime);
		if (line && line !== this.currentLine) {
			this.currentLine = line;
			this.emit("line", line);
		}

		const word = this.ttml.getWordAt(this.currentTime);
		if (word && word !== this.currentWord) {
			this.currentWord = word;
			this.emit("lyric", word);
		}
	}
}
