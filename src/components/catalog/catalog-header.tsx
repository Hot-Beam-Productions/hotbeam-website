import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import styles from "./catalog.module.css";

interface CatalogHeaderProps {
  title: string;
  subtitle?: string;
  back?: { href: string; label: string };
}

export function CatalogHeader({ title, subtitle, back }: CatalogHeaderProps) {
  return (
    <header className={styles.banner}>
      <div className={styles.wrap}>
        {back && (
          <Link href={back.href} className={styles.back}>
            <ChevronLeft size={18} aria-hidden="true" />
            {back.label}
          </Link>
        )}
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
    </header>
  );
}
