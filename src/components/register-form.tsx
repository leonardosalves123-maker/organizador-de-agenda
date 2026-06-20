"use client";

import { useFormState, useFormStatus } from "react-dom";
import { AlertCircle, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { registerAction, type RegisterState } from "@/app/registrar/actions";

const initial: RegisterState = null;

export function RegisterForm() {
  const [state, formAction] = useFormState(registerAction, initial);
  return (
    <Card>
      <CardContent className="p-6">
        <form action={formAction} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="orgName">Nome do escritório</Label>
            <Input id="orgName" name="orgName" required minLength={2} maxLength={120} placeholder="Ex: Silva & Souza Advogados" />
            <p className="text-xs text-muted-foreground">
              Você será o <strong>administrador</strong> deste escritório e poderá adicionar sua equipe depois.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="name">Seu nome</Label>
            <Input id="name" name="name" required minLength={2} maxLength={100} placeholder="Seu nome" />
          </div>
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
              autoComplete="new-password"
              required
              minLength={6}
              maxLength={72}
            />
            <p className="text-xs text-muted-foreground">Mínimo 6 caracteres.</p>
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
      <UserPlus className="mr-2 h-4 w-4" />
      {pending ? "Criando..." : "Criar conta"}
    </Button>
  );
}
