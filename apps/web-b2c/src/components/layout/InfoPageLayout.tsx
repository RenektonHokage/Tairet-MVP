import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { PublicLayout } from "@/components/prelaunch/PublicLayout";

interface InfoPageLayoutProps {
  page?: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
}

export default function InfoPageLayout({ page = "legal", title, subtitle, children }: InfoPageLayoutProps) {
  return <PublicLayout page={page} title={title}>
    <section className="tf-page r4"><div className="tf-wrap">
      <Link className="tf-back" to={page === "informacion" ? "/" : "/informacion"}>
        {page === "informacion" ? "Volver al inicio" : "Volver a Información"}
      </Link>
      <header className="r4-heading"><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</header>
      {children}
    </div></section>
  </PublicLayout>;
}
