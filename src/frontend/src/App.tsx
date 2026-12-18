import { router } from "@/router";
import { JournalSync } from "@/components/JournalSync";
import { ExtensionCaptureBridge } from "@/components/ExtensionCaptureBridge";
import { RouterProvider } from "@tanstack/react-router";

export default function App() {
  return (
    <JournalSync>
      <ExtensionCaptureBridge />
      <RouterProvider router={router} />
    </JournalSync>
  );
}
