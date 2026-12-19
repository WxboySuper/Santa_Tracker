export declare function escapeHtml(value: unknown): string;
export declare function safeOffsetMinutes(value: unknown, fallback: number | undefined): number | undefined;
export declare function reviewRowsMatchRoute(nodes: unknown[], html: string, countryNames?: Record<string, string>): boolean;
export declare function transitEastwardReason(kind: 'delivery' | 'return', isEastward: boolean, reason?: string): string | undefined;
export declare function validatePinnedSchedule(nodes: unknown[], maxSpeedKmh: number, latestReturnUtc: string, maxP90SpeedKmh?: number): string[];
export declare function publishAfterArtifacts(writeArtifacts: () => Promise<void>, publish: () => Promise<void>): Promise<void>;
