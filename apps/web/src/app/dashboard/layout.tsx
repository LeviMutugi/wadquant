import { auth, signOut } from "@/auth";
import { redirect } from "next/navigation";
import { DashboardNav } from "@/components/dashboard-nav";
import { Button } from "@/components/ui/button";
import { WalkthroughProvider } from "@/components/walkthrough-provider";
import { Toaster } from "sonner";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user) redirect("/");

  return (
    <WalkthroughProvider>
      <div className="flex min-h-screen">
        <DashboardNav />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-12 items-center justify-between border-b border-slate-800 px-6">
            <div className="font-mono text-[11px] uppercase tracking-widest text-slate-500">
              Console
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-400">
                {session.user.email}
              </span>
              <form
                action={async () => {
                  "use server";
                  await signOut({ redirectTo: "/" });
                }}
              >
                <Button type="submit" variant="ghost" size="sm">
                  Sign out
                </Button>
              </form>
            </div>
          </header>
          <main className="flex-1 overflow-y-auto p-6">{children}</main>
        </div>
        <Toaster theme="dark" position="bottom-right" richColors />
      </div>
    </WalkthroughProvider>
  );
}
