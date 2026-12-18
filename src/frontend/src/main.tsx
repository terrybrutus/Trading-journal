import { InternetIdentityProvider } from "@caffeineai/core-infrastructure";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

BigInt.prototype.toJSON = function () {
  return this.toString();
};

declare global {
  interface BigInt {
    toJSON(): string;
  }
}

// Preserve existing local preferences during the journal rename.
for (const [oldKey, newKey] of [
  ["quantumJournalBins", "profitYellowJournalBins"],
  ["quantum.openaiApiKey", "profitYellow.openaiApiKey"],
]) {
  const saved = localStorage.getItem(oldKey);
  if (saved !== null) {
    if (localStorage.getItem(newKey) === null)
      localStorage.setItem(newKey, saved);
    localStorage.removeItem(oldKey);
  }
}

const queryClient = new QueryClient();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <InternetIdentityProvider>
      <App />
    </InternetIdentityProvider>
  </QueryClientProvider>,
);
