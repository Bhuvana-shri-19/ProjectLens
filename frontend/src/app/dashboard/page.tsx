"use client";

/**
 * ProjectLens — AI Powered Project Evaluation Platform
 * Single-file dashboard page containing all UI, styles and stage logic.
 *
 * Stages:
 *   idle    -> AnalyzeForm (GitHub URL; ZIP upload coming soon)
 *   loading -> Animated multi-step progress
 *   results -> Full evaluation report (score, categories, summary, etc.)
 *
 * Dependencies: react, lucide-react, tailwindcss.
 * No external component files are required — everything lives here.
 */

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../context/AuthContext";
import {
  LayoutDashboard,
  History,
  Settings,
  Sparkles,
  Bell,
  Upload,
  Link2,
  Loader2,
  Check,
  Menu,
  User,
  Lock,
  Shield,
  Zap,
  LogOut,
  ArrowRight,
  Clock,
  X,
  Users,
} from "lucide-react";
import {
  TARGET_ROLES,
  EXPERIENCE_LEVELS,
  AnalyzeResultData,
  HistoryProjectRecord,
} from "../../lib/evaluationTypes";
import {
  buildAnalyzeRequestBody,
  normalizeHistoryCardState,
} from "../../lib/evaluationHelpers";
import { EvaluationReport } from "../../components/EvaluationReport";

/**
 * Custom GitHub icon component since it's missing from the current lucide-react version.
 */
const GitHub = (props: React.SVGProps<SVGSVGElement>) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.28 1.15-.28 2.35 0 3.5-.73 1.02-1.08 2.25-1 3.5 0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
    <path d="M9 18c-4.51 2-5-2-7-2" />
  </svg>
);

/* ---------------------------------------------------------------------------
 * Inline styles — design tokens, glassmorphism, gradients, glow effects.
 * Scoped to this page so the file is fully self-contained.
 * ------------------------------------------------------------------------- */
const PageStyles = () => (
  <style>{`
    .pl-root {
      --pl-bg: 230 25% 6%;
      --pl-fg: 220 20% 95%;
      --pl-muted-fg: 220 12% 65%;
      --pl-border: 230 20% 18%;
      --pl-card: 230 25% 12% / 0.55;
      --pl-primary: 265 90% 66%;
      --pl-accent: 195 95% 60%;
      --pl-success: 150 70% 50%;
      --pl-warning: 38 95% 60%;
      --pl-gradient: linear-gradient(135deg, hsl(265 90% 66%), hsl(220 95% 65%));
      --pl-glow: 0 0 40px hsl(265 90% 66% / 0.35);
      --pl-glow-accent: 0 0 30px hsl(195 95% 60% / 0.25);

      min-height: 100vh;
      background-color: hsl(var(--pl-bg));
      color: hsl(var(--pl-fg));
      background-image:
        radial-gradient(ellipse at top left, hsl(265 70% 18% / 0.6), transparent 55%),
        radial-gradient(ellipse at bottom right, hsl(195 80% 18% / 0.5), transparent 55%);
      background-attachment: fixed;
      font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      font-size: 17px;
    }
    .pl-root { font-size: 1.05rem; }
    .pl-glass {
      background: hsl(230 25% 15% / 0.85);
      border: 1px solid hsl(230 30% 70% / 0.2);
      backdrop-filter: blur(28px);
      -webkit-backdrop-filter: blur(28px);
      box-shadow: 0 20px 60px -12px hsl(230 60% 2% / 0.8);
    }
    .pl-glass-bright {
      background: hsl(230 25% 20% / 0.98);
      border: 1px solid hsl(230 30% 85% / 0.35);
      backdrop-filter: blur(40px);
      box-shadow: 0 30px 80px -12px hsl(0 0% 0% / 0.95);
    }
    .pl-gradient-bg { background: var(--pl-gradient); }
    .pl-gradient-text {
      background: var(--pl-gradient);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }
    .pl-glow { box-shadow: var(--pl-glow); }
    .pl-glow-accent { box-shadow: var(--pl-glow-accent); }
    .pl-glow-border { position: relative; }
    .pl-glow-border::before {
      content: "";
      position: absolute; inset: -1px;
      border-radius: inherit;
      padding: 1px;
      background: var(--pl-gradient);
      -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
      -webkit-mask-composite: xor;
              mask-composite: exclude;
      opacity: .5;
      pointer-events: none;
      transition: opacity .3s ease;
    }
    .pl-glow-border:hover::before { opacity: 1; }

    @keyframes pl-fade-in   { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
    @keyframes pl-pulse-glow{ 0%,100% { box-shadow: 0 0 20px hsl(var(--pl-primary) / 0.4); }
                              50%     { box-shadow: 0 0 40px hsl(var(--pl-primary) / 0.7); } }
    .pl-fade-in    { animation: pl-fade-in 0.5s ease-out; }
    .pl-pulse-glow { animation: pl-pulse-glow 2.5s ease-in-out infinite; }

    .pl-input {
      width: 100%; height: 3rem;
      padding: 0 0.75rem 0 2.5rem;
      border-radius: 0.75rem;
      background: hsl(230 25% 6% / 0.6);
      border: 1px solid hsl(var(--pl-border));
      color: hsl(var(--pl-fg));
      font-size: 0.875rem;
      outline: none;
      transition: border-color .2s, box-shadow .2s;
    }
    .pl-input::placeholder { color: hsl(var(--pl-muted-fg)); }
    .pl-input:focus {
      border-color: hsl(var(--pl-primary) / 0.5);
      box-shadow: 0 0 0 3px hsl(var(--pl-primary) / 0.15);
    }

    .pl-btn-primary {
      display: inline-flex; align-items: center; justify-content: center; gap: .5rem;
      width: 100%; height: 3rem;
      border-radius: 0.75rem;
      background: var(--pl-gradient);
      color: hsl(var(--pl-bg));
      font-weight: 600; font-size: 1rem;
      box-shadow: var(--pl-glow);
      transition: transform .2s, box-shadow .2s, opacity .2s;
      cursor: pointer; border: 0;
    }
    .pl-btn-primary:hover:not(:disabled) {
      transform: scale(1.01);
      box-shadow: 0 0 60px hsl(var(--pl-primary) / 0.6);
    }
    .pl-btn-primary:disabled { opacity: .5; cursor: not-allowed; }

    .pl-btn-outline {
      display: inline-flex; align-items: center; gap: .5rem;
      padding: .5rem 1rem;
      border-radius: 0.75rem;
      background: transparent;
      border: 1px solid hsl(var(--pl-border));
      color: hsl(var(--pl-fg));
      font-size: .875rem; font-weight: 500;
      transition: border-color .2s, box-shadow .2s;
      cursor: pointer;
    }
    .pl-btn-outline:hover {
      border-color: hsl(var(--pl-primary) / 0.5);
      box-shadow: var(--pl-glow);
    }

    .pl-icon-btn {
      display: inline-flex; align-items: center; justify-content: center;
      width: 2.5rem; height: 2.5rem;
      border-radius: 999px;
      background: transparent; border: 0; color: hsl(var(--pl-fg));
      cursor: pointer; position: relative;
      transition: background .2s;
    }
    .pl-icon-btn:hover { background: hsl(230 20% 14%); }

    .pl-sidebar-item {
      display: flex; align-items: center; gap: .75rem;
      width: 100%;
      padding: .65rem .85rem;
      border-radius: .75rem;
      background: transparent; border: 0;
      color: hsl(var(--pl-fg) / 0.8);
      font-size: .875rem; font-weight: 500;
      cursor: pointer; text-align: left;
      transition: background .2s, color .2s, box-shadow .2s;
    }
    .pl-sidebar-item:hover { background: hsl(230 20% 12%); color: hsl(var(--pl-fg)); }
    .pl-sidebar-item.is-active {
      background: var(--pl-gradient);
      color: hsl(var(--pl-bg));
      box-shadow: var(--pl-glow);
    }
  `}</style>
);

/* ---------------------------------------------------------------------------
 * Sidebar
 * ------------------------------------------------------------------------- */
const NAV = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "history",   label: "Analyzed Projects", icon: History },
  { key: "settings",  label: "Settings", icon: Settings },
];

function Sidebar({ open, onClose, active, onSelect }: { open: boolean; onClose: () => void; active: string; onSelect: (key: string) => void }) {
  return (
    <>
      {open && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-30 bg-black/50 backdrop-blur-sm md:hidden"
        />
      )}
      <aside
        className={`fixed md:static z-40 h-screen w-64 shrink-0 border-r border-white/5 bg-[hsl(230_25%_7%)] transition-transform md:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center gap-2 p-4">
          <div className="pl-gradient-bg pl-glow flex h-9 w-9 items-center justify-center rounded-xl">
            <Sparkles className="h-5 w-5" style={{ color: "hsl(230 25% 6%)" }} />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold">ProjectLens</div>
            <div className="text-[10px] opacity-60">AI Evaluation</div>
          </div>
        </div>
        <div className="px-3">
          <div className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-wider opacity-50">
            Menu
          </div>
          <nav className="flex flex-col gap-1">
            {NAV.map((it) => {
              const Icon = it.icon;
              return (
                <button
                  key={it.key}
                  onClick={() => {
                    onSelect(it.key);
                    if (window.innerWidth < 768) onClose();
                  }}
                  className={`pl-sidebar-item ${active === it.key ? "is-active" : ""}`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{it.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </aside>
    </>
  );
}

/* ---------------------------------------------------------------------------
 * Topbar
 * ------------------------------------------------------------------------- */
function Topbar({
  onMenu,
  onViewAllNotifs,
  onNavigate,
  user,
  onLogout,
}: {
  onMenu: () => void;
  onViewAllNotifs: () => void;
  onNavigate: (key: string) => void;
  user: { name: string; email: string; avatar?: string };
  onLogout?: () => void;
}) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const router = useRouter();

  const DEMO_NOTIFS = [
    { id: 1, title: "Analysis Complete", desc: "Your project 'Lens-Core' has been analyzed.", time: "2m ago", type: "success" },
    { id: 2, title: "New Feature", desc: "Settings panel is now live! Explore customization.", time: "1h ago", type: "info" },
    { id: 3, title: "Security Alert", desc: "Update your GitHub token for better security.", time: "5h ago", type: "warning" },
  ];

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-white/5 bg-[hsl(230_25%_6%/0.6)] px-4 backdrop-blur-xl md:px-6">
      <div className="flex items-center gap-3">
        <button onClick={onMenu} className="pl-icon-btn md:hidden" aria-label="Menu">
          <Menu className="h-5 w-5" />
        </button>
        <div className="hidden sm:block">
          <h2 className="text-base font-semibold">
            Welcome back, <span className="pl-gradient-text">{(user.name || "User").split(' ')[0]}</span> 👋
          </h2>
          <p className="text-xs opacity-60">Let&apos;s evaluate something brilliant today.</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <div className="relative">
          <button 
            onClick={() => setNotifOpen(!notifOpen)}
            className={`pl-icon-btn ${notifOpen ? "bg-white/10" : ""}`} 
            aria-label="Notifications"
          >
            <Bell className="h-5 w-5" />
            <span
              className="pl-glow-accent pl-pulse-glow absolute right-2 top-2 h-2 w-2 rounded-full"
              style={{ background: "hsl(var(--pl-accent))" }}
            />
          </button>

          {notifOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setNotifOpen(false)} />
              <div className="pl-glass-bright absolute right-0 mt-2 z-20 w-[350px] origin-top-right rounded-2xl p-5 animate-in fade-in zoom-in-95 duration-200">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-base font-bold">Notifications</h3>
                  <button onClick={() => setNotifOpen(false)} className="opacity-40 hover:opacity-100">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="space-y-3">
                  {DEMO_NOTIFS.map((n) => (
                    <div key={n.id} className="group relative rounded-xl bg-white/5 p-3 transition hover:bg-white/10">
                      <div className="flex justify-between gap-2">
                        <div className="text-[13px] font-semibold">{n.title}</div>
                        <div className="flex items-center gap-1 text-[10px] opacity-40">
                          <Clock className="h-3 w-3" />
                          {n.time}
                        </div>
                      </div>
                      <div className="mt-1 text-[11px] leading-relaxed opacity-60">{n.desc}</div>
                    </div>
                  ))}
                </div>
                <button 
                  onClick={() => {
                    setNotifOpen(false);
                    onViewAllNotifs();
                  }}
                  className="mt-4 w-full py-2 text-center text-xs font-semibold text-purple-400 hover:underline"
                >
                  View all notifications
                </button>
              </div>
            </>
          )}
        </div>
        
        <div className="relative">
          <button 
            onClick={() => setProfileOpen(!profileOpen)}
            className={`flex items-center gap-2 rounded-full border border-white/10 bg-white/5 p-1 pr-3 transition hover:border-[hsl(var(--pl-primary)/0.5)] hover:shadow-[var(--pl-glow)] ${profileOpen ? "border-[hsl(var(--pl-primary)/0.5)] shadow-[var(--pl-glow)]" : ""}`}
          >
            {user.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.avatar}
                alt={user.name}
                className="h-8 w-8 rounded-full object-cover border border-white/20"
              />
            ) : (
              <span className="pl-gradient-bg flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold" style={{ color: "hsl(230 25% 6%)" }}>
                {(user.name || "U").charAt(0).toUpperCase()}
              </span>
            )}
            <span className="hidden text-sm font-medium sm:inline">{(user.name || "User").split(' ')[0]}</span>
          </button>

          {profileOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setProfileOpen(false)} />
              <div className="pl-glass-bright absolute right-0 mt-2 z-20 w-64 origin-top-right rounded-2xl p-3 animate-in fade-in zoom-in-95 duration-200">
                <div className="mb-2 px-3 py-2">
                  <div className="text-base font-bold">{user.name}</div>
                  <div className="text-xs opacity-60">{user.email}</div>
                </div>
                <div className="h-px bg-white/5 mx-2 mb-2" />
                <button 
                  onClick={() => {
                    setProfileOpen(false);
                    onNavigate("settings");
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-xs transition hover:bg-white/5"
                >
                  <User className="h-4 w-4 opacity-60" />
                  Edit Profile
                </button>
                <button className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition hover:bg-white/5">
                  <Users className="h-4 w-4 opacity-70" />
                  Switch Account
                </button>
                <button className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition hover:bg-white/5">
                  <Users className="h-4 w-4 opacity-70" />
                  Add Account
                </button>
                <button 
                  onClick={() => {
                    setProfileOpen(false);
                    onNavigate("settings");
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition hover:bg-white/5"
                >
                  <Settings className="h-4 w-4 opacity-70" />
                  Preferences
                </button>
                <div className="h-px bg-white/10 mx-2 my-2" />
                <button 
                  onClick={() => {
                    if (onLogout) onLogout();
                    router.push("/login");
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-red-400 transition hover:bg-red-500/10"
                >
                  <LogOut className="h-4 w-4" />
                  Log Out
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

/* ---------------------------------------------------------------------------
 * Stage 1 — Analyze form
 * ------------------------------------------------------------------------- */
function AnalyzeForm({
  onAnalyze,
}: {
  onAnalyze: (input: {
    githubUrl: string;
    targetRole?: string;
    experienceLevel?: string;
  }) => void;
}) {
  const [url, setUrl] = useState("");
  const [targetRole, setTargetRole] = useState("");
  const [experienceLevel, setExperienceLevel] = useState("");

  return (
    <section className="pl-fade-in">
      <div className="mb-8 text-center">
        <div
          className="mb-4 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs"
          style={{
            borderColor: "hsl(var(--pl-primary) / 0.3)",
            background: "hsl(var(--pl-primary) / 0.1)",
            color: "hsl(var(--pl-primary))",
          }}
        >
          <Sparkles className="h-3 w-3" /> AI-powered analysis
        </div>
        <h1 className="text-3xl font-bold tracking-tight md:text-4xl">
          Ready to analyze your <span className="pl-gradient-text">project?</span>
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-sm opacity-70 md:text-base">
          Paste a GitHub repository link and get structured technical evaluation across the 10-dimension
          methodology.
        </p>
      </div>

      <div className="pl-glass pl-glow-border mx-auto max-w-2xl rounded-2xl p-6 md:p-8">
        <label className="mb-2 block text-sm font-medium opacity-70">GitHub repository URL</label>
        <div className="relative mb-4">
          <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 opacity-60" />
          <input
            className="pl-input"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://github.com/username/repository"
          />
        </div>

        <div className="mb-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="target-role-select"
              className="mb-1.5 block text-xs font-medium opacity-70"
            >
              Target Role <span className="opacity-60">(optional)</span>
            </label>
            <select
              id="target-role-select"
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              className="pl-input !pl-3"
            >
              <option value="" className="bg-[hsl(230_25%_10%)] text-white">
                Auto-detect from repository
              </option>
              {TARGET_ROLES.map((role) => (
                <option key={role} value={role} className="bg-[hsl(230_25%_10%)] text-white">
                  {role}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="experience-level-select"
              className="mb-1.5 block text-xs font-medium opacity-70"
            >
              Experience Level <span className="opacity-60">(optional)</span>
            </label>
            <select
              id="experience-level-select"
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value)}
              className="pl-input !pl-3"
            >
              <option value="" className="bg-[hsl(230_25%_10%)] text-white">
                Provisional Fresher baseline
              </option>
              {EXPERIENCE_LEVELS.map((level) => (
                <option key={level} value={level} className="bg-[hsl(230_25%_10%)] text-white">
                  {level}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mb-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-white/10" />
          <span className="text-xs opacity-60">or</span>
          <div className="h-px flex-1 bg-white/10" />
        </div>

        <div
          aria-disabled="true"
          className="flex cursor-not-allowed items-center justify-between gap-3 rounded-xl border border-dashed border-white/10 bg-white/[0.03] px-4 py-4 text-sm opacity-60"
        >
          <div className="flex items-center gap-3">
            <Upload className="h-4 w-4 shrink-0" />
            <div className="text-left">
              <span className="font-medium">Upload ZIP file</span>
              <p className="text-xs opacity-70">
                ZIP archive analysis is not available yet — evaluate via public GitHub URL above.
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider opacity-80">
            Coming Soon
          </span>
        </div>

        <button
          onClick={() =>
            onAnalyze({
              githubUrl: url,
              targetRole: targetRole || undefined,
              experienceLevel: experienceLevel || undefined,
            })
          }
          disabled={!url.trim()}
          className="pl-btn-primary mt-6"
        >
          <Sparkles className="h-4 w-4" />
          Analyze Project
        </button>

        <p className="mt-4 flex items-center justify-center gap-2 text-xs opacity-60">
          <GitHub className="h-3 w-3" /> Works with public GitHub repositories
        </p>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------------------
 * Stage 2 — Loading
 * ------------------------------------------------------------------------- */
const LOADING_STEPS = [
  "Reading repository...",
  "Evaluating code quality...",
  "Analyzing architecture...",
  "Generating AI insights...",
];

function LoadingState() {
  const [current, setCurrent] = useState(0);
  useEffect(() => {
    if (current >= LOADING_STEPS.length - 1) {
      return;
    }
    const t = setTimeout(() => setCurrent((c) => c + 1), 1100);
    return () => clearTimeout(t);
  }, [current]);

  return (
    <div className="pl-fade-in mx-auto max-w-xl">
      <div className="pl-glass rounded-2xl p-8">
        <div className="mb-6 flex items-center justify-center">
          <div className="relative h-20 w-20">
            <div className="pl-gradient-bg pl-pulse-glow absolute inset-0 rounded-full opacity-30 blur-2xl" />
            <Loader2 className="absolute inset-0 m-auto h-12 w-12 animate-spin" style={{ color: "hsl(var(--pl-primary))" }} />
          </div>
        </div>
        <h3 className="mb-6 text-center text-lg font-semibold">Analyzing your project</h3>
        <ul className="space-y-3">
          {LOADING_STEPS.map((s, i) => {
            const done = i < current;
            const active = i === current;
            return (
              <li
                key={s}
                className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition-all ${
                  active
                    ? "border-[hsl(var(--pl-primary)/0.4)] bg-[hsl(var(--pl-primary)/0.1)]"
                    : done
                    ? "border-white/10 bg-white/5"
                    : "border-white/5 bg-white/[0.02] opacity-60"
                }`}
              >
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full ${
                    done
                      ? "bg-[hsl(var(--pl-success)/0.2)] text-[hsl(var(--pl-success))]"
                      : active
                      ? "bg-[hsl(var(--pl-primary)/0.2)] text-[hsl(var(--pl-primary))]"
                      : "bg-white/10 opacity-70"
                  }`}
                >
                  {done ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : active ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  )}
                </span>
                <span className={`text-sm ${active ? "" : "opacity-70"}`}>{s}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Stage 3 — Evaluation report rendered via EvaluationReport component
 * ------------------------------------------------------------------------- */

/* ---------------------------------------------------------------------------
 * Page (default export)
 * ------------------------------------------------------------------------- */
type Stage = "idle" | "loading" | "results";

/* ---------------------------------------------------------------------------
 * Settings View
 * ------------------------------------------------------------------------- */
interface DashboardUserProfile {
  name: string;
  email: string;
  avatar?: string;
  bio?: string;
  authProvider?: "local" | "google";
}

function SettingsView({
  user,
  onUpdate,
}: {
  user: DashboardUserProfile;
  onUpdate: (data: DashboardUserProfile) => void;
}) {
  const [activeTab, setActiveTab] = useState("profile");
  const [profile, setProfile] = useState(user);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const [aiConfig, setAiConfig] = useState({
    deepAnalysis: true,
    securityFocus: false,
    model: "openai/gpt-oss-120b"
  });

  const [securityStep, setSecurityStep] = useState<"overview" | "change-password">("overview");

  const TABS = [
    { key: "profile", label: "Profile", icon: User },
    { key: "ai",      label: "AI Config", icon: Zap },
    { key: "security", label: "Security", icon: Lock },
  ];

  const handleProfileSave = () => {
    setIsSaving(true);
    setTimeout(() => {
      onUpdate(profile);
      setIsSaving(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    }, 800);
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold tracking-tight">Account Settings</h1>
        <p className="text-sm opacity-60">Manage your profile and AI preferences.</p>
      </div>

      <div className="flex flex-col gap-8 lg:flex-row">
        {/* Tabs */}
        <aside className="w-full lg:w-48 shrink-0">
          <nav className="flex gap-1 lg:flex-col">
            {TABS.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.key}
                  onClick={() => setActiveTab(t.key)}
                  className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition-all duration-200 ${
                    activeTab === t.key
                      ? "bg-white/10 text-white shadow-[var(--pl-glow)]"
                      : "text-white/50 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span className="hidden sm:inline">{t.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Content */}
        <div className="flex-1 space-y-6">
          {activeTab === "profile" && (
            <div className="pl-glass space-y-6 rounded-3xl p-8">
              <div className="flex items-center gap-6">
                {profile.avatar ? (
                  <div className="relative flex h-20 w-20 items-center justify-center rounded-full">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={profile.avatar}
                      alt={profile.name}
                      className="h-20 w-20 rounded-full object-cover border-2 border-[hsl(var(--pl-primary)/0.5)] shadow-[var(--pl-glow)]"
                    />
                  </div>
                ) : (
                  <div className="pl-gradient-bg pl-glow relative flex h-20 w-20 items-center justify-center rounded-full text-2xl font-bold" style={{ color: "hsl(230 25% 6%)" }}>
                    {(profile.name || "U").charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <h3 className="text-lg font-semibold">{profile.name}</h3>
                  <p className="text-sm opacity-60">{profile.email}</p>
                  {profile.authProvider === "google" && (
                    <span className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-blue-500/10 text-blue-400 border border-blue-500/20">
                      <span className="h-1.5 w-1.5 rounded-full bg-blue-400"></span> Google Account
                    </span>
                  )}
                </div>
              </div>

              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wider opacity-50">Full Name</label>
                  <input 
                    type="text" 
                    value={profile.name} 
                    onChange={(e) => setProfile({...profile, name: e.target.value})}
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm outline-none transition focus:border-[hsl(var(--pl-primary)/0.5)] focus:ring-1 focus:ring-[hsl(var(--pl-primary)/0.2)]" 
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wider opacity-50">Email Address</label>
                  <input 
                    type="email" 
                    value={profile.email} 
                    onChange={(e) => setProfile({...profile, email: e.target.value})}
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm outline-none transition focus:border-[hsl(var(--pl-primary)/0.5)] focus:ring-1 focus:ring-[hsl(var(--pl-primary)/0.2)]" 
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <label className="text-xs font-semibold uppercase tracking-wider opacity-50">Bio</label>
                  <textarea 
                    rows={3} 
                    value={profile.bio} 
                    onChange={(e) => setProfile({...profile, bio: e.target.value})}
                    className="w-full resize-none rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm outline-none transition focus:border-[hsl(var(--pl-primary)/0.5)] focus:ring-1 focus:ring-[hsl(var(--pl-primary)/0.2)]" 
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-4 pt-4">
                {saveSuccess && <span className="text-xs text-green-400 animate-in fade-in slide-in-from-right-2">Profile updated!</span>}
                <button 
                  onClick={handleProfileSave}
                  disabled={isSaving}
                  className="pl-btn-primary"
                >
                  {isSaving ? "Saving..." : "Update Profile"}
                </button>
              </div>
            </div>
          )}

          {activeTab === "ai" && (
            <div className="pl-glass space-y-6 rounded-3xl p-8">
              <div className="space-y-1">
                <h3 className="text-lg font-semibold">AI Configuration</h3>
                <p className="text-sm opacity-60">Tune how ProjectLens evaluates your code.</p>
              </div>

              <div className="space-y-6">
                <div 
                  onClick={() => setAiConfig({...aiConfig, deepAnalysis: !aiConfig.deepAnalysis})}
                  className="flex cursor-pointer items-center justify-between rounded-2xl bg-white/5 p-4 transition hover:bg-white/10"
                >
                  <div className="flex gap-4">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-500/20 text-purple-400">
                      <Zap className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold">Deep Analysis</div>
                      <div className="text-xs opacity-60">Perform thorough evaluation of logic and patterns.</div>
                    </div>
                  </div>
                  <div className={`h-6 w-11 rounded-full p-1 transition-colors ${aiConfig.deepAnalysis ? "bg-purple-500" : "bg-white/10"}`}>
                    <div className={`h-4 w-4 rounded-full bg-white transition-transform ${aiConfig.deepAnalysis ? "translate-x-5" : "translate-x-0"}`} />
                  </div>
                </div>

                <div 
                  onClick={() => setAiConfig({...aiConfig, securityFocus: !aiConfig.securityFocus})}
                  className="flex cursor-pointer items-center justify-between rounded-2xl bg-white/5 p-4 transition hover:bg-white/10"
                >
                  <div className="flex gap-4">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/20 text-blue-400">
                      <Shield className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold">Security Focus</div>
                      <div className="text-xs opacity-60">Prioritize vulnerability detection and best practices.</div>
                    </div>
                  </div>
                  <div className={`h-6 w-11 rounded-full p-1 transition-colors ${aiConfig.securityFocus ? "bg-blue-500" : "bg-white/10"}`}>
                    <div className={`h-4 w-4 rounded-full bg-white transition-transform ${aiConfig.securityFocus ? "translate-x-5" : "translate-x-0"}`} />
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold uppercase tracking-wider opacity-50">
                      Evaluation Model
                    </label>
                    <span className="text-[11px] opacity-55">
                      Configured on backend via Groq
                    </span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div
                      className="flex flex-col gap-1 rounded-xl border border-[hsl(var(--pl-primary)/0.5)] bg-[hsl(var(--pl-primary)/0.1)] p-4 text-left shadow-[var(--pl-glow)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold">Groq AI</span>
                        <span className="rounded-full bg-[hsl(var(--pl-primary)/0.2)] px-2 py-0.5 text-[10px] font-semibold text-white">
                          Active
                        </span>
                      </div>
                      <span className="text-xs font-mono opacity-80">{aiConfig.model}</span>
                      <span className="text-[10px] opacity-60">
                        Powers 10-dimension evidence-based GitHub repository evaluations.
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled
                      aria-disabled="true"
                      className="flex cursor-not-allowed flex-col gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-left opacity-55"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold">Custom Model Selection</span>
                        <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-semibold uppercase">
                          Unavailable
                        </span>
                      </div>
                      <span className="text-[10px] opacity-70">
                        Model switching is disabled; all evaluations use the backend-configured Groq model.
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "security" && (
            <div className="pl-glass space-y-6 rounded-3xl p-8">
              {securityStep === "overview" ? (
                <>
                  <div className="space-y-1">
                    <h3 className="text-lg font-semibold">Security</h3>
                    <p className="text-sm opacity-60">Manage your password and account security.</p>
                  </div>

                  <div className="space-y-4">
                    <button 
                      onClick={() => setSecurityStep("change-password")}
                      className="flex w-full items-center justify-between rounded-2xl bg-white/5 p-4 transition hover:bg-white/10"
                    >
                      <div className="flex items-center gap-3">
                        <Lock className="h-5 w-5 text-yellow-400/70" />
                        <span className="text-sm font-medium">Change Password</span>
                      </div>
                      <ArrowRight className="h-4 w-4 opacity-30" />
                    </button>
                    <button className="flex w-full items-center justify-between rounded-2xl bg-white/5 p-4 transition hover:bg-white/10">
                      <div className="flex items-center gap-3">
                        <Shield className="h-5 w-5 text-blue-400/70" />
                        <span className="text-sm font-medium">Two-Factor Authentication</span>
                      </div>
                      <div className="text-[10px] font-bold uppercase text-red-500/70">Disabled</div>
                    </button>
                  </div>
                </>
              ) : (
                <div className="space-y-6 animate-in fade-in zoom-in-95 duration-300">
                  <div className="flex items-center gap-3">
                    <button onClick={() => setSecurityStep("overview")} className="opacity-40 hover:opacity-100">
                      <X className="h-5 w-5" />
                    </button>
                    <h3 className="text-lg font-semibold">Update Password</h3>
                  </div>
                  
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label className="text-xs font-semibold uppercase tracking-wider opacity-50">Current Password</label>
                      <input type="password" placeholder="••••••••" className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm outline-none focus:border-[hsl(var(--pl-primary)/0.5)]" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-semibold uppercase tracking-wider opacity-50">New Password</label>
                      <input type="password" placeholder="••••••••" className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm outline-none focus:border-[hsl(var(--pl-primary)/0.5)]" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-semibold uppercase tracking-wider opacity-50">Confirm New Password</label>
                      <input type="password" placeholder="••••••••" className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm outline-none focus:border-[hsl(var(--pl-primary)/0.5)]" />
                    </div>
                  </div>

                  <div className="flex gap-3 pt-2">
                    <button onClick={() => setSecurityStep("overview")} className="flex-1 rounded-xl bg-white/5 py-3 text-sm font-semibold transition hover:bg-white/10">Cancel</button>
                    <button onClick={() => setSecurityStep("overview")} className="pl-btn-primary flex-1">Update Password</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Notifications View
 * ------------------------------------------------------------------------- */
function NotificationsView() {
  const NOTIFICATIONS = [
    { id: 1, title: "Evaluation Complete", desc: "Project 'AI-Vision' analysis is ready for review.", time: "10m ago", icon: Sparkles, color: "text-purple-400", bg: "bg-purple-500/10" },
    { id: 2, title: "Security Vulnerability", desc: "High priority: 2 vulnerabilities found in 'Web-Core' dependencies.", time: "2h ago", icon: Shield, color: "text-red-400", bg: "bg-red-500/10" },
    { id: 3, title: "GitHub Sync Success", desc: "Repository index updated successfully.", time: "5h ago", icon: GitHub, color: "text-blue-400", bg: "bg-blue-500/10" },
    { id: 4, title: "New AI Model Available", desc: "Lens-Core v4.2 is now available for deep analysis.", time: "1d ago", icon: Zap, color: "text-yellow-400", bg: "bg-yellow-500/10" },
    { id: 5, title: "System Update", desc: "ProjectLens dashboard underwent scheduled maintenance.", time: "2d ago", icon: Settings, color: "text-slate-400", bg: "bg-slate-500/10" },
  ];

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold tracking-tight">Notifications Center</h1>
        <p className="text-sm opacity-60">Keep track of your project evaluations and system updates.</p>
      </div>

      <div className="pl-glass overflow-hidden rounded-3xl">
        <div className="divide-y divide-white/5">
          {NOTIFICATIONS.map((n) => {
            const Icon = n.icon;
            return (
              <div key={n.id} className="group flex items-start gap-4 p-6 transition hover:bg-white/[0.02]">
                <div className={`mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${n.bg} ${n.color}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <div className="flex-1 space-y-1">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold">{n.title}</h4>
                    <span className="text-[10px] opacity-40">{n.time}</span>
                  </div>
                  <p className="text-sm leading-relaxed opacity-60">{n.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { user: authUser, token, logout, updateUser } = useAuth();
  const [stage, setStage] = useState<Stage>("idle");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeNav, setActiveNav] = useState("dashboard");
  const [customProfile, setCustomProfile] = useState<DashboardUserProfile | null>(null);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalyzeResultData | null>(null);
  const [historyProjects, setHistoryProjects] = useState<HistoryProjectRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [selectedHistoryProject, setSelectedHistoryProject] = useState<HistoryProjectRecord | null>(null);

  const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

  useEffect(() => {
    if (activeNav !== "history" || !token) return;

    const loadHistory = async () => {
      setHistoryLoading(true);
      setHistoryError(null);
      try {
        const response = await fetch(`${API_BASE_URL}/api/projects`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Unable to load project history.");
        setHistoryProjects(Array.isArray(payload.data) ? payload.data : []);
      } catch (error) {
        setHistoryError(error instanceof Error ? error.message : "Unable to load project history.");
      } finally {
        setHistoryLoading(false);
      }
    };

    loadHistory();
  }, [activeNav, token, API_BASE_URL]);

  const openHistoryProject = async (id: string) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/projects/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to load this evaluation.");
      setSelectedHistoryProject(payload.data);
      setHistoryError(null);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "Unable to load this evaluation.");
    }
  };

  const removeHistoryProject = async (id: string) => {
    if (!window.confirm("Delete this saved project evaluation?")) return;
    try {
      const response = await fetch(`${API_BASE_URL}/api/projects/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to delete this project.");
      setHistoryProjects((items) => items.filter((item) => item._id !== id));
      if (selectedHistoryProject?._id === id) setSelectedHistoryProject(null);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "Unable to delete this project.");
    }
  };

  const user: DashboardUserProfile = customProfile || {
    name: authUser?.name || "Bhuvana Shri",
    email: authUser?.email || "bhuvana@example.com",
    avatar: authUser?.avatar || "",
    bio: authUser?.bio || "AI enthusiast and full-stack developer passionate about building intelligent systems.",
    authProvider: authUser?.authProvider || "google",
  };

  const handleUserUpdate = (data: DashboardUserProfile) => {
    setCustomProfile(data);
    updateUser(data);
  };

  const handleAnalyze = async (input: {
    githubUrl: string;
    targetRole?: string;
    experienceLevel?: string;
  }) => {
    setAnalyzeError(null);
    setAnalysisResult(null);
    setStage("loading");

    try {
      const requestBody = buildAnalyzeRequestBody(input);
      const response = await fetch(`${API_BASE_URL}/api/projects/analyze`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          // Attach the JWT token so only authenticated users can trigger analysis
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(requestBody),
      });

      if (response.status === 401) {
        setAnalyzeError("Session expired. Please log in again.");
        setStage("idle");
        return;
      }

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        setAnalyzeError(payload?.error || "Analysis failed. Please try again.");
        setStage("idle");
        return;
      }

      const data = payload?.data;
      if (!payload?.success || !data || !data.evaluation) {
        setAnalyzeError("The evaluation service returned an unexpected response.");
        setStage("idle");
        return;
      }

      setAnalysisResult({
        id: data.id,
        githubUrl: requestBody.githubUrl,
        repoInfo: data.repoInfo || {},
        evaluation: data.evaluation,
        evaluationView: data.evaluationView,
        createdAt: data.createdAt,
      });

      // Success — advance to results with real evaluation data
      setStage("results");
    } catch {
      setAnalyzeError("Could not reach the server. Make sure the backend is running.");
      setStage("idle");
    }
  };

  return (
    <div className="pl-root flex w-full">
      <PageStyles />
      <Sidebar 
        open={sidebarOpen} 
        onClose={() => setSidebarOpen(false)} 
        active={activeNav}
        onSelect={(key) => setActiveNav(key)}
      />
      <div className="flex min-h-screen flex-1 flex-col">
        <Topbar 
          onMenu={() => setSidebarOpen(true)} 
          onViewAllNotifs={() => setActiveNav("notifications")}
          onNavigate={(key) => setActiveNav(key)}
          user={user}
          onLogout={logout}
        />
        <main className="flex-1 px-4 py-8 md:px-8 md:py-12">
          <div className="mx-auto w-full max-w-5xl">
            {activeNav === "dashboard" && (
              <>
                {stage === "idle" && (
                  <>
                    {analyzeError && (
                      <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
                        {analyzeError}
                      </div>
                    )}
                    <AnalyzeForm onAnalyze={handleAnalyze} />
                  </>
                )}
                {stage === "loading" && <LoadingState />}
                {stage === "results" && analysisResult && (
                  <EvaluationReport
                    repoInfo={analysisResult.repoInfo}
                    evaluation={analysisResult.evaluation}
                    evaluationView={analysisResult.evaluationView}
                    githubUrl={analysisResult.githubUrl}
                    createdAt={analysisResult.createdAt}
                    headerActionLabel="Analyze another"
                    onHeaderAction={() => {
                      setAnalysisResult(null);
                      setStage("idle");
                    }}
                  />
                )}
              </>
            )}
            {activeNav === "settings" && <SettingsView user={user} onUpdate={handleUserUpdate} />}
            {activeNav === "notifications" && <NotificationsView />}
            {activeNav === "history" && (
              <section className="space-y-6">
                <div>
                  <h1 className="text-3xl font-bold tracking-tight">Analysis History</h1>
                  <p className="mt-2 text-sm opacity-60">Your saved project evaluations.</p>
                </div>
                {historyError && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{historyError}</div>}
                {historyLoading ? (
                  <div className="pl-glass rounded-2xl p-10 text-center"><Loader2 className="mx-auto mb-3 h-7 w-7 animate-spin" /><p className="text-sm opacity-70">Loading your evaluations...</p></div>
                ) : historyProjects.length === 0 ? (
                  <div className="pl-glass rounded-3xl p-12 text-center">
                    <History className="mx-auto mb-4 h-12 w-12 opacity-20" />
                    <h2 className="text-xl font-bold">No saved evaluations yet</h2>
                    <p className="mt-2 text-sm opacity-60">Analyze a GitHub repository and it will appear here.</p>
                  </div>
                ) : (
                  <div className="grid gap-4">
                    {historyProjects.map((project) => {
                      const card = normalizeHistoryCardState(project);
                      return (
                        <article
                          key={project._id}
                          className="pl-glass flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="truncate text-lg font-semibold">
                                {project.projectName}
                              </h2>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                  card.format === "v1"
                                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                    : card.format === "unsupported"
                                    ? "border-red-500/30 bg-red-500/10 text-red-300"
                                    : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                                }`}
                              >
                                {card.badgeLabel}
                              </span>
                              {card.format === "v1" && project.targetRole && (
                                <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] opacity-80">
                                  {project.targetRole}
                                </span>
                              )}
                              {card.format === "v1" && project.experienceLevel && (
                                <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] opacity-80">
                                  {project.experienceLevel}
                                </span>
                              )}
                            </div>
                            <a
                              href={project.githubUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="block truncate text-sm text-purple-300 hover:underline"
                            >
                              {project.githubUrl}
                            </a>
                            <div className="flex flex-wrap items-center gap-3 text-xs opacity-55">
                              <span>{new Date(project.createdAt).toLocaleString()}</span>
                              {card.coverageText && <span>• {card.coverageText}</span>}
                            </div>
                            {card.compatibilityNote && (
                              <p className="text-xs text-amber-200/80">{card.compatibilityNote}</p>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-3">
                            <div className="text-right">
                              <div className="text-2xl font-bold">{card.scoreText}</div>
                              <div className="text-xs opacity-60">
                                {card.scoreLabel ? `${card.scoreLabel} • ` : ""}
                                {card.scoreSubtitle}
                              </div>
                            </div>
                            <button
                              onClick={() => openHistoryProject(project._id)}
                              className="pl-btn-outline"
                            >
                              View
                            </button>
                            <button
                              onClick={() => removeHistoryProject(project._id)}
                              className="pl-btn-outline border-red-500/30 text-red-300"
                              aria-label={`Delete ${project.projectName}`}
                            >
                              Delete
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
                {selectedHistoryProject && (
                  <div className="pl-glass rounded-2xl p-6">
                    <EvaluationReport
                      repoInfo={selectedHistoryProject.repoInfo}
                      evaluation={selectedHistoryProject.evaluation}
                      evaluationView={selectedHistoryProject.evaluationView}
                      githubUrl={selectedHistoryProject.githubUrl}
                      projectName={selectedHistoryProject.projectName}
                      createdAt={selectedHistoryProject.createdAt}
                      headerActionLabel="Close"
                      onHeaderAction={() => setSelectedHistoryProject(null)}
                    />
                  </div>
                )}
              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
