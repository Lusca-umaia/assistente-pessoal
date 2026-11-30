import { redirect } from "next/navigation";
import { AlertCircleIcon } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/session";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getCurrentUser()) redirect("/");
  const { error } = await searchParams;

  return (
    <Card className="w-full max-w-md">
      <CardContent className="space-y-6 py-4">
        <div className="space-y-2 text-center">
          <h1 className="hud-glow font-display text-2xl font-semibold tracking-[0.4em] text-hud-cyan">J.A.R.V.I.S.</h1>
          <p className="text-sm text-muted-foreground">
            Conecte sua conta Google para ver a agenda, as reuniões e as tarefas do dia na sua
            central pessoal.
          </p>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* <a> comum: a rota redireciona para o Google. */}
        <Button asChild size="lg" className="w-full">
          <a href="/api/auth/google">Entrar com Google</a>
        </Button>

        <p className="text-center text-xs text-muted-foreground">
          Acesso somente leitura ao Google Calendar e ao Google Drive.
        </p>
      </CardContent>
    </Card>
  );
}
