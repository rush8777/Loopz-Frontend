import { NavLink } from "react-router-dom";

export function KnowledgeTabs() {
  return <nav aria-label="Knowledge sections" className="mb-5 flex gap-1 border-b">
    {[["Sources", "/knowledge"], ["Interface", "/knowledge/interface"]].map(([label, path]) =>
      <NavLink key={path} to={path} end={label === "Sources"} className={({ isActive }) => `border-b-2 px-4 py-2 text-sm font-medium ${isActive ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
        {label}
      </NavLink>)}
  </nav>;
}
