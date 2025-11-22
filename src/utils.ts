export function parseTime(timeStr: string): number {
	if (!timeStr) return 0;
	const parts = timeStr.split(":");
	let seconds = 0;
	if (parts.length === 3) {
		// HH:MM:SS.mmm
		seconds += Number.parseInt(parts[0] as string, 10) * 3600;
		seconds += Number.parseInt(parts[1] as string, 10) * 60;
		seconds += Number.parseFloat(parts[2] as string);
	} else if (parts.length === 2) {
		// MM:SS.mmm
		seconds += Number.parseInt(parts[0] as string, 10) * 60;
		seconds += Number.parseFloat(parts[1] as string);
	} else {
		// SS.mmm
		seconds += Number.parseFloat(parts[0] as string);
	}
	return seconds;
}

export function formatTime(seconds: number): string {
	const mins = Math.floor(seconds / 60);
	const secs = (seconds % 60).toFixed(3);
	return `${mins.toString().padStart(2, "0")}:${secs.padStart(6, "0")}`;
}

export function formatLrcTime(seconds: number): string {
	const mins = Math.floor(seconds / 60);
	// Truncate to 2 decimal places instead of rounding
	const secs = Math.floor((seconds % 60) * 100) / 100;
	return `${mins.toString().padStart(2, "0")}:${secs.toFixed(2).padStart(5, "0")}`;
}
