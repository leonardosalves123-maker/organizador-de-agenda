"use client";

import { useFormState, useFormStatus } from "react-dom";
import { AlertCircle, LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { loginAction, type LoginState } from "@/app/login/actions";

const initial: LoginState = null;

export function LoginForm({ from }: { from?: string }) {
  const [state, formAction] = useFormState(loginAction, initial);
  return (
    <Card>
      <CardContent className="p-6">
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="from" value={from ?? "/tarefas"} />
          <div className="space-y-1.5">
            <Label htmlFor="email">E-mail</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              placeholder="seu@email.com"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Senha</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              minLength={6}
            />
          </div>
          {state?.error && (
            <div className="flex items-center gap-2 rounded-md border border-cat-urgente/30 bg-cat-urgente/10 px-3 py-2 text-sm text-cat-urgente">
              <AlertCircle className="h-4 w-4" />
              {state.error}
            </div>
          )}
          <SubmitButton />
        </form>
      </CardContent>
    </Card>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-full" disabled={pending}>
      <LogIn className="mr-2 h-4 w-4" />
      {pending ? "Entrando..." : "Entrar"}
    </Button>
  );
}
