import { notFound } from "next/navigation";
import { MonitorDetailClient } from "@/components/MonitorDetailClient";
import { NotFoundError } from "@/lib/errors";
import { getMonitorDetail } from "@/services/monitor-service";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function MonitorDetailPage({ params }: PageProps) {
  const { id } = await params;

  try {
    const monitor = await getMonitorDetail(id);
    return <MonitorDetailClient initialMonitor={monitor} />;
  } catch (error) {
    if (error instanceof NotFoundError) {
      notFound();
    }
    throw error;
  }
}

