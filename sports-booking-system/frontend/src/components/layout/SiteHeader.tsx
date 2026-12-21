import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  CalendarCheck,
  FileText,
  Gift,
  LogOut,
  Menu,
  MessageCircle,
  Search,
  ShieldCheck,
  User,
  UsersRound,
  X
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { APP_NAME } from "../../lib/constants";
import { useAuth } from "../../features/auth/hooks/useAuth";
import { NotificationBell } from "./NotificationBell";

export function SiteHeader() {
  const { t } = useTranslation("header");
  const { isAuthenticated, user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isHomePage = pathname === "/";

  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchKeyword, setSearchKeyword] = useState("");
  const searchPopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!searchOpen) return;
    function handleOutside(event: MouseEvent) {
      if (searchPopoverRef.current && !searchPopoverRef.current.contains(event.target as Node)) {
        setSearchOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setSearchOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [searchOpen]);

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = searchKeyword.trim();
    setMobileOpen(false);
    setSearchOpen(false);
    navigate(trimmed ? `/courts?keyword=${encodeURIComponent(trimmed)}` : "/courts");
  }

  const navItems = useMemo(
    () => [
      { label: t("nav.home"), to: "/" },
      { label: t("nav.explore"), to: "/courts" },
      { label: t("nav.vouchers"), to: "/vouchers" },
      { label: t("nav.teammates"), to: "/teammates" },
      { label: t("nav.blog"), to: "/blogs" },
      { label: t("nav.tournaments"), to: "/tournaments" }
    ],
    [t]
  );

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/85 bg-white/95 text-ink shadow-[0_1px_12px_-4px_rgba(15,23,42,0.06)] backdrop-blur-xl">
      <div className="mx-auto flex h-[68px] max-w-[1380px] items-center justify-between gap-4 px-4 sm:px-6">
        {/* Left: Brand + Primary Navigation */}
        <div className="flex shrink-0 items-center gap-3 xl:gap-5">
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2.5 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            aria-label={APP_NAME}
          >
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-emerald-600 to-teal-500 text-sm font-black tracking-tight text-white shadow-sm">
              SB
            </span>
            <span className="hidden text-[18px] font-black tracking-tight text-ink sm:block">
              {t("brand.name")}
            </span>
          </Link>

          <nav className="hidden shrink-0 items-center gap-0.5 lg:flex" aria-label="Điều hướng chính">
            {navItems.map((item) => (
              <NavLink key={item.to} end={item.to === "/"} className={({ isActive }) => navClass(isActive)} to={item.to}>
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Center/Right: Inline Search only on wide 2xl screens (hidden on HomePage); clean popover below 2xl */}
        <div className="hidden shrink-0 items-center justify-end gap-2 lg:flex">
          {!isHomePage ? (
            <form
              onSubmit={handleSearchSubmit}
              className="hidden w-60 items-center gap-2 rounded-full border border-slate-200 bg-slate-50/90 px-3.5 py-1.5 transition focus-within:border-emerald-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-emerald-100 2xl:flex"
            >
              <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <label className="sr-only" htmlFor="site-search">{t("search.label")}</label>
              <input
                id="site-search"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                className="w-full bg-transparent text-xs font-semibold text-ink outline-none placeholder:text-slate-400"
                placeholder={t("search.placeholder")}
              />
            </form>
          ) : null}

          {/* Compact Search Popover trigger on HomePage (all desktop sizes) and on inner pages below 2xl */}
          <div ref={searchPopoverRef} className={`relative ${isHomePage ? "block" : "2xl:hidden"}`}>
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Tìm nhanh sân thể thao"
              aria-expanded={searchOpen}
              className={`grid h-10 w-10 place-items-center rounded-full border transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                searchOpen
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-slate-200/90 bg-white text-slate-600 hover:border-emerald-300 hover:bg-emerald-50/70 hover:text-emerald-700"
              }`}
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>
            {searchOpen && (
              <form
                onSubmit={handleSearchSubmit}
                className="absolute right-0 top-full z-50 mt-2 flex w-80 items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"
              >
                <Search className="ml-2 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <input
                  autoFocus
                  value={searchKeyword}
                  onChange={(e) => setSearchKeyword(e.target.value)}
                  className="w-full bg-transparent py-1.5 text-sm font-medium text-ink outline-none placeholder:text-slate-400"
                  placeholder="Tìm tên sân, khu vực..."
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-700"
                >
                  Tìm
                </button>
              </form>
            )}
          </div>

          <PartnerLink isPartner={user?.role === "PARTNER"} />

          {isAuthenticated ? (
            <>
              <NotificationBell />
              <UserMenu role={user?.role} onLogout={logout} />
            </>
          ) : (
            <div className="flex items-center gap-1.5 pl-1">
              <Link
                to="/login"
                className="rounded-full px-3.5 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-100 hover:text-emerald-700"
              >
                {t("actions.login")}
              </Link>
              <Link
                to="/register"
                className="rounded-full bg-ink px-4 py-2 text-sm font-bold text-white transition hover:bg-emerald-700"
              >
                {t("actions.register")}
              </Link>
            </div>
          )}
        </div>

        {/* Mobile Right Controls (Bell + Menu) */}
        <div className="flex items-center gap-2 lg:hidden">
          {isAuthenticated && <NotificationBell />}
          <button
            type="button"
            className="grid h-10 w-10 place-items-center rounded-full border border-slate-200 bg-white text-ink transition hover:bg-slate-50"
            aria-label={mobileOpen ? t("actions.closeMenu") : t("actions.openMenu")}
            onClick={() => setMobileOpen((open) => !open)}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="max-h-[calc(100dvh-68px)] overflow-y-auto border-t border-slate-200 bg-white px-4 py-5 shadow-lg lg:hidden">
          <form onSubmit={handleSearchSubmit} className="mb-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <input
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              className="w-full bg-transparent text-sm font-medium outline-none"
              placeholder={t("search.placeholder")}
            />
          </form>
          <div className="grid gap-1.5">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                end={item.to === "/"}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => mobileNavClass(isActive)}
                to={item.to}
              >
                {item.label}
              </NavLink>
            ))}
            <NavLink
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) => mobileNavClass(isActive)}
              to={user?.role === "PARTNER" ? "/partner/dashboard" : "/partner"}
            >
              {t("partnerArea.title")}
            </NavLink>
            <NavLink
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) => mobileNavClass(isActive)}
              to={!isAuthenticated ? "/login" : user?.role === "USER" ? "/user/profile" : `/${user?.role?.toLowerCase()}/dashboard`}
            >
              {t("user.account")}
            </NavLink>
            {isAuthenticated && user?.role === "USER" && (
              <>
                <NavLink onClick={() => setMobileOpen(false)} className={({ isActive }) => mobileNavClass(isActive)} to="/user/bookings">
                  {t("user.bookingHistory")}
                </NavLink>
                <NavLink onClick={() => setMobileOpen(false)} className={({ isActive }) => mobileNavClass(isActive)} to="/user/vouchers">
                  {t("user.myVouchers")}
                </NavLink>
                <NavLink onClick={() => setMobileOpen(false)} className={({ isActive }) => mobileNavClass(isActive)} to="/user/team-groups">
                  {t("user.joinedGroups")}
                </NavLink>
                <NavLink onClick={() => setMobileOpen(false)} className={({ isActive }) => mobileNavClass(isActive)} to="/user/teammates">
                  {t("user.myTeammatePosts")}
                </NavLink>
                <NavLink onClick={() => setMobileOpen(false)} className={({ isActive }) => mobileNavClass(isActive)} to="/user/blogs">
                  {t("user.myPosts")}
                </NavLink>
              </>
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-4">
            {!isAuthenticated ? (
              <>
                <Link to="/login" onClick={() => setMobileOpen(false)} className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-center text-sm font-bold text-ink">
                  {t("actions.login")}
                </Link>
                <Link to="/register" onClick={() => setMobileOpen(false)} className="flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-center text-sm font-bold text-white">
                  {t("actions.register")}
                </Link>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  logout();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-600"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                {t("user.logout")}
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

function PartnerLink({ isPartner }: { isPartner: boolean }) {
  const { t } = useTranslation("header");
  return (
    <Link
      to={isPartner ? "/partner/dashboard" : "/partner"}
      className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-3 text-[13px] font-bold text-emerald-800 transition hover:border-emerald-300 hover:bg-emerald-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 xl:px-3.5"
    >
      <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
      <span className="hidden xl:inline">{t("partnerArea.title")}</span>
      <span className="xl:hidden">Đối tác</span>
    </Link>
  );
}

function UserMenu({ role, onLogout }: { role?: string; onLogout: () => void }) {
  const { t } = useTranslation("header");
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const profilePath = role === "USER" ? "/user/profile" : `/${role?.toLowerCase()}/dashboard`;
  const items = [
    { label: role === "USER" ? t("user.profile") : t("user.dashboard", "Bảng điều khiển"), to: profilePath, icon: User },
    ...(role === "USER"
      ? [
          { label: t("user.bookingHistory"), to: "/user/bookings", icon: CalendarCheck },
          { label: t("user.myVouchers"), to: "/user/vouchers", icon: Gift },
          { label: t("user.joinedGroups"), to: "/user/team-groups", icon: MessageCircle },
          { label: t("user.myTeammatePosts"), to: "/user/teammates", icon: UsersRound },
          { label: t("user.myPosts"), to: "/user/blogs", icon: FileText }
        ]
      : role === "PARTNER"
        ? [{ label: t("user.myPosts"), to: "/partner/blogs", icon: FileText }]
        : [])
  ];

  useEffect(() => {
    if (!open) return;
    function handleClick(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className={`inline-flex h-10 items-center gap-2 rounded-full border px-3 text-sm font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
          open
            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
            : "border-slate-200/90 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/70"
        }`}
        aria-expanded={open}
        aria-label={t("user.account")}
      >
        <User className="h-4 w-4" aria-hidden="true" />
        <span className="hidden max-w-24 truncate xl:inline">{t("user.account")}</span>
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-2.5 w-64 rounded-2xl border border-slate-200/85 bg-white p-2 shadow-[0_12px_36px_-8px_rgba(15,23,42,0.18)] ring-1 ring-slate-900/5">
          {items.map((item) => (
            <Link
              key={item.label}
              to={item.to}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-emerald-50/70 hover:text-emerald-800"
            >
              <item.icon className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              {item.label}
            </Link>
          ))}
          <div className="my-1.5 border-t border-slate-100" />
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onLogout();
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-semibold text-rose-600 transition hover:bg-rose-50"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            {t("user.logout")}
          </button>
        </div>
      )}
    </div>
  );
}

function navClass(isActive: boolean) {
  return `whitespace-nowrap rounded-full px-2.5 py-1.5 text-[13px] font-semibold transition xl:px-3 xl:text-[13.5px] ${
    isActive ? "bg-emerald-50 font-bold text-emerald-700" : "text-slate-600 hover:bg-slate-100/80 hover:text-ink"
  }`;
}

function mobileNavClass(isActive: boolean) {
  return `rounded-xl px-3.5 py-2.5 text-sm font-bold transition ${
    isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-50 text-slate-700 hover:bg-slate-100"
  }`;
}
