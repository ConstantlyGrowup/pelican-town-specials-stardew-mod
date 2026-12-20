import { useEffect, useState, type PropsWithChildren } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppLoadingScreen } from "../components/ui/AppLoadingScreen";
import { LocaleProvider } from "../i18n/locale";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
    },
  },
});

type AppProvidersProps = PropsWithChildren<{
  /**
   * Session bootstrap to finish before the app renders (Tech Pack T5A). Until
   * it settles the parchment loading screen shows, so no page fires requests
   * before the launch token has been exchanged.
   */
  boot?: Promise<unknown>;
}>;

export function AppProviders({ children, boot }: AppProvidersProps) {
  return (
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>{boot ? <BootGate boot={boot}>{children}</BootGate> : children}</LocaleProvider>
    </QueryClientProvider>
  );
}

function BootGate({ boot, children }: PropsWithChildren<{ boot: Promise<unknown> }>) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    const settle = () => {
      if (alive) setReady(true);
    };
    boot.then(settle, settle);
    return () => {
      alive = false;
    };
  }, [boot]);
  return ready ? <>{children}</> : <AppLoadingScreen />;
}
