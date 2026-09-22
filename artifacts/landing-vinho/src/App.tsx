import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import Registration from "@/pages/Registration";
import Confirmation from "@/pages/Confirmation";
import { I18nProvider, detectLocale, localePath } from "./i18n";
import { useEffect } from "react";

const queryClient = new QueryClient();

function Redirect({ target }: { target: string }) {
  const [, setLocation] = useLocation();
  useEffect(() => { setLocation(target, { replace: true }); }, [setLocation, target]);
  return null;
}
function Router() {
  return (
    <Switch>
      <Route path="/" component={() => <Redirect target={localePath(detectLocale())} />} />
      <Route path="/confirmacao" component={() => <Redirect target={localePath(detectLocale(), true)} />} />
      <Route path="/pt" component={Registration} />
      <Route path="/en" component={Registration} />
      <Route path="/es" component={Registration} />
      <Route path="/it" component={Registration} />
      <Route path="/fr" component={Registration} />
      <Route path="/pt/confirmacao" component={Confirmation} />
      <Route path="/en/confirmacao" component={Confirmation} />
      <Route path="/es/confirmacao" component={Confirmation} />
      <Route path="/it/confirmacao" component={Confirmation} />
      <Route path="/fr/confirmacao" component={Confirmation} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <I18nProvider>
            <Router />
          </I18nProvider>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
