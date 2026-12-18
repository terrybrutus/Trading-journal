import { ExtensionCaptureBridge } from "@/components/ExtensionCaptureBridge";
import { JournalSync } from "@/components/JournalSync";
import { router } from "@/router";
import { RouterProvider } from "@tanstack/react-router";

export default function App() {
  return (
    <JournalSync>
      <ExtensionCaptureBridge />
      <RouterProvider router={router} />
    </JournalSync>
  );
}
