import { DashboardClient } from "@/components/DashboardClient";
import { listMonitors } from "@/services/monitor-service";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const monitors = await listMonitors();
  const globalForDemo = globalThis as unknown as {
    demoTargetVersion?: "v1" | "v2" | "v3";
  };
  const initialDemoVersion = globalForDemo.demoTargetVersion ?? "v1";

  return (
    <DashboardClient
      initialMonitors={monitors}
      initialDemoVersion={initialDemoVersion}
    />
  );
}

