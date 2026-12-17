import { getSite, pageMeta } from "@/lib/site";
import { Policy } from "@/components/hb/policy";
export async function generateMetadata() {
  const { privacy } = await getSite();
  return pageMeta("/privacy-policy", privacy.seoTitle, privacy.seoDescription);
}
export default function Page() {
  return <Policy name="privacy" path="/privacy-policy" />;
}
