import type { Metadata } from "next";
import { isLocal } from "@/lib/hb-server";
import { Workspace } from "@/components/admin/workspace";
import "./admin.css";

export const metadata: Metadata = {
  title: { absolute: "Website admin | Hot Beam Productions" },
  robots: { index: false, follow: false, noarchive: true },
};

export const dynamic = "force-dynamic";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <Workspace local={isLocal()}>{children}</Workspace>;
}
