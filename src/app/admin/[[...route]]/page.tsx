import { AdminScreen } from "@/components/admin/admin-screen";

export default async function AdminPage({ params }: { params: Promise<{ route?: string[] }> }) {
  const { route = [] } = await params;
  return <AdminScreen route={route.map(decodeURIComponent)} />;
}
