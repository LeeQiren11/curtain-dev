import { ContactLauncher } from "./ContactLauncher";
import { getContactChannels, resolveVisitorCountry } from "@/lib/contact/channels";

/** 前台各布局共用：读取各国联系渠道与访客国家（已选国家优先，其次 IP），渲染“联系客服”入口 */
export async function SiteContact() {
  const [channels, country] = await Promise.all([getContactChannels(), resolveVisitorCountry()]);
  return <ContactLauncher channels={channels} country={country} />;
}
