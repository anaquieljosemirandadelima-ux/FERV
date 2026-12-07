// Release gate: never activate the unreviewed protocol by default.
export const chatV3Enabled=process.env.EXPO_PUBLIC_FERV_CHAT_V3_ENABLED==='true';
export const chatV3Url=process.env.EXPO_PUBLIC_FERV_CHAT_V3_URL??'';
