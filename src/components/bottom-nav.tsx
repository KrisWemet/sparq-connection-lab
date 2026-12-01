import { BookOpen, HandHelping, Home, MessageCircle, NotebookPen } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useAuth } from "@/lib/auth-context";
import { TIME_OUT_HIDDEN_ON, openTimeOut } from "@/lib/time-out";

const navItems = [
  { icon: Home, label: "Home", path: "/dashboard" },
  { icon: BookOpen, label: "Journeys", path: "/journeys" },
  { icon: MessageCircle, label: "Connect", path: "/connect" },
  { icon: NotebookPen, label: "Journal", path: "/journal" },
 ] as const;

const hiddenNavPrefixes = [
  "/",
  "/auth",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/onboarding",
  "/onboarding-flow",
  "/rehearsal",
];

const secondaryAccessPrefixes = [
  "/profile",
  "/settings",
  "/subscription",
  "/trust-center",
  "/privacy",
  "/terms",
];

type NavOwner = (typeof navItems)[number]["label"] | null;

function matchesPath(pathname: string, target: string) {
  return pathname === target || pathname.startsWith(`${target}/`);
}

export function shouldHideNav(pathname: string) {
  return hiddenNavPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
    || secondaryAccessPrefixes.some((prefix) => matchesPath(pathname, prefix));
}

function getPrimaryNavOwner(pathname: string): NavOwner {
  if (matchesPath(pathname, "/dashboard") || matchesPath(pathname, "/daily-growth")) {
    return "Home";
  }

  if (matchesPath(pathname, "/journeys")) {
    return "Journeys";
  }

  if (
    ["/connect", "/messages", "/go-connect", "/translator", "/join-partner"].some((path) =>
      matchesPath(pathname, path),
    )
  ) {
    return "Connect";
  }

  if (matchesPath(pathname, "/journal")) {
    return "Journal";
  }

  return null;
}

export function BottomNav() {
  const router = useRouter();
  // Drop the #hash too: reset links arrive as /reset-password#access_token=…
  const pathname = router.asPath.split(/[?#]/)[0];
  const activeOwner = getPrimaryNavOwner(pathname);
  const { user } = useAuth();
  const showTimeOut = Boolean(user) && !TIME_OUT_HIDDEN_ON.has(router.pathname);

  if (shouldHideNav(pathname)) {
    return null;
  }

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
      <div className="mx-auto flex max-w-lg items-center gap-2">
        <div
          className="flex min-w-0 flex-1 items-center justify-between rounded-[30px] border border-popover/70 bg-brand-linen/88 px-4 py-3 shadow-[0_18px_42px_hsl(var(--shadow)/0.16)] backdrop-blur-2xl"
          style={{
            boxShadow: "0 18px 42px hsl(var(--shadow)/0.16)",
          }}
        >
          {navItems.map((item) => {
            const isActive = activeOwner === item.label;

            return (
              <Link
                key={item.label}
                href={item.path}
                aria-current={isActive ? "page" : undefined}
                className="press flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[22px] hover:bg-popover/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <div
                  className={`flex h-9 w-11 items-center justify-center rounded-full border transition-colors duration-150 ${
                    isActive ? "border-brand-primary/12 bg-brand-primary/12 shadow-inner" : "border-transparent bg-transparent"
                  }`}
                >
                  <item.icon
                    size={22}
                    strokeWidth={isActive ? 2.5 : 1.8}
                    className={isActive ? "text-brand-hover" : "text-brand-taupe"}
                  />
                </div>
                <span className={`text-xs font-semibold ${isActive ? "text-brand-hover" : "text-brand-taupe"}`}>
                  {item.label}
                </span>
              </Link>
            );
          })}
      </div>
        {showTimeOut && (
          <button
            type="button"
            onClick={openTimeOut}
            aria-label="Take a time out"
            title="Take a time out"
            className="press flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_18px_42px_hsl(var(--shadow)/0.16)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <HandHelping size={24} aria-hidden="true" />
          </button>
        )}
      </div>
    </nav>
  );
}
