import { getSite, pageMeta } from "@/lib/site";
import { Policy } from "@/components/hb/policy";
export async function generateMetadata() {
  const { terms } = await getSite();
  return pageMeta("/terms-of-use", terms.seoTitle, terms.seoDescription);
}
export default function Page() {
  return <Policy name="terms" path="/terms-of-use" />;
}
