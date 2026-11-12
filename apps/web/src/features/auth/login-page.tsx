import { zodResolver } from "@hookform/resolvers/zod";
import { loginSchema, type LoginInput } from "@barberbot/shared";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Navigate, useLocation, useNavigate } from "react-router";
import { BrandMark } from "@/components/layout/brand-mark";
import { errorMessage } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { DEMO_CREDENTIALS } from "@/mocks/demo-credentials";
import { useAuth } from "./use-auth";

export function LoginPage() {
  const { state, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [formError, setFormError] = useState<string | null>(null);
  const from = (location.state as { from?: string } | null)?.from ?? "/";

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });
  const { errors, isSubmitting } = form.formState;

  if (state.status === "authenticated") return <Navigate to={from} replace />;

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      await login(values);
      void navigate(from, { replace: true });
    } catch (error) {
      setFormError(errorMessage(error));
    }
  });

  const fillDemo = (email: string, password: string) => {
    form.setValue("email", email, { shouldValidate: true });
    form.setValue("password", password, { shouldValidate: true });
    form.setFocus("password");
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-12">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <BrandMark />
          <p className="text-sm text-muted-foreground">Admin dashboard for the WhatsApp booking agent</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-xl">Sign in</CardTitle>
            <CardDescription>Use one of the demo accounts below.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void onSubmit(e)} noValidate>
              <FieldGroup>
                <Field data-invalid={errors.email ? true : undefined}>
                  <FieldLabel htmlFor="email">Email</FieldLabel>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="username"
                    aria-invalid={errors.email ? true : undefined}
                    {...form.register("email")}
                  />
                  <FieldError errors={[errors.email]} />
                </Field>
                <Field data-invalid={errors.password ? true : undefined}>
                  <FieldLabel htmlFor="password">Password</FieldLabel>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    aria-invalid={errors.password ? true : undefined}
                    {...form.register("password")}
                  />
                  <FieldError errors={[errors.password]} />
                </Field>
                {formError ? (
                  <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-destructive">
                    {formError}
                  </p>
                ) : null}
                <Button type="submit" size="lg" disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : null}
                  Sign in
                </Button>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>

        <section aria-labelledby="demo-heading" className="rounded-lg border bg-surface p-4">
          <h2 id="demo-heading" className="text-sm font-semibold">
            Demo accounts
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Staff can do everything except manage barbers, services and opening hours.
          </p>
          <ul className="mt-3 flex flex-col gap-2">
            {DEMO_CREDENTIALS.map((cred) => (
              <li key={cred.role} className="flex items-center justify-between gap-2 rounded-md bg-muted px-3 py-2">
                <div className="min-w-0 text-sm">
                  <p className="font-medium capitalize">{cred.role}</p>
                  <p className="truncate font-mono text-xs text-muted-foreground">
                    {cred.email} · {cred.password}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fillDemo(cred.email, cred.password)}
                  aria-label={`Fill in the ${cred.role} demo account`}
                >
                  Use
                </Button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
