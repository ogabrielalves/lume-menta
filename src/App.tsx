import { NotificationStack } from "@/components/organisms/NotificationStack";
import { ConnectionFormPage } from "@/pages/ConnectionFormPage";
import { ConnectionsPage } from "@/pages/ConnectionsPage";
import { ConnectionTypePage } from "@/pages/ConnectionTypePage";
import { WorkspacePage } from "@/pages/WorkspacePage";
import { useNavigationStore } from "@/stores/navigationStore";
import type { Page } from "@/stores/navigationStore";
import { useNotificationStore } from "@/stores/notificationStore";

function renderPage(page: Page) {
  const isWorkspace = page.name === "workspace";

  if (isWorkspace) return <WorkspacePage />;

  return (
    <>
      <ConnectionsPage />
      {page.name === "connectionType" && <ConnectionTypePage />}
      {page.name === "connectionForm" && (
        <ConnectionFormPage engine={page.engine} editing={page.editing} prefill={page.prefill} />
      )}
    </>
  );
}

export function App() {
  const page = useNavigationStore((state) => state.page);
  const items = useNotificationStore((state) => state.items);
  const dismiss = useNotificationStore((state) => state.dismiss);

  return (
    <>
      {renderPage(page)}
      <NotificationStack items={items} onDismiss={dismiss} />
    </>
  );
}
