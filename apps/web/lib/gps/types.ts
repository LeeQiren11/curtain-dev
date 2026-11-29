/** GPS 适配层接口（13.1）——业务代码只依赖这里，不依赖具体供应商。 */
export type GpsSource = "gps" | "lbs" | "wifi" | "carrier" | "manual" | "unknown";

export type GpsPoint = {
  tagId: string; // 贴片编号 tag_code
  lat: number;
  lng: number;
  accuracy_m?: number;
  source: GpsSource;
  battery_pct?: number;
  recorded_at: string; // ISO 时间
};

export interface GpsProvider {
  name: string;
  validateTag(tagId: string): Promise<{ ok: boolean; reason?: string }>;
  activate?(tagId: string): Promise<void>;
  getLastPosition(tagId: string): Promise<GpsPoint | null>;
  getTrack(tagId: string, from: Date, to: Date): Promise<GpsPoint[]>;
  parseWebhook(req: Request): Promise<GpsPoint[]>; // 校验签名并解析；签名错误必须抛出 gps_webhook_unauthorized
}
