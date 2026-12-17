"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search, ChevronRight } from "lucide-react";
import type { RentalItem, RentalsSettings } from "@/lib/types";
import { CatalogMedia } from "./catalog-media";
import { referenceOnly, findEquipment, services } from "./entries";
import styles from "./catalog.module.css";

interface InventoryProps {
  heading: string;
  items: RentalItem[];
  categories: RentalsSettings["categories"];
}

export function Inventory({ heading, items, categories }: InventoryProps) {
  const filters = useSearchParams();
  const available = new Set(items.map((item) => item.category));
  const priority = categories.map(({ value }) => value);
  const departments = Array.from(available).sort((a, b) => {
    const order = (value: string) => (priority.includes(value) ? priority.indexOf(value) : priority.length);
    return order(a) - order(b);
  });
  const names = new Map(categories.map(({ value, label }) => [value, label]));
  const options = [
    { value: "all", label: names.get("all") || "All" },
    ...departments.map((value) => ({ value, label: names.get(value) || services[value] })),
  ];
  const category = options.find(({ value }) => value === filters.get("category"))?.value || "all";
  const query = filters.get("q")?.slice(0, 100) || "";
  const results = findEquipment(items, category, query);

  function filter(nextCategory: string, nextQuery: string) {
    // Keep the filtered catalog shareable, including on return from a detail page.
    const url = new URL(window.location.href);
    if (nextCategory === "all") url.searchParams.delete("category");
    else url.searchParams.set("category", nextCategory);
    if (nextQuery) url.searchParams.set("q", nextQuery);
    else url.searchParams.delete("q");
    window.history.replaceState(null, "", url);
  }

  return (
    <section
      className={`${styles.wrap} ${styles.inventory}`}
      id="inventory"
      aria-labelledby="inventory-title"
    >
      <div className={styles.toolbar}>
        <h2 id="inventory-title">{heading}</h2>
        <label className={styles.search}>
          <Search aria-hidden="true" size={19} />
          <input
            type="search"
            maxLength={100}
            aria-label="Search equipment"
            placeholder="Search by model, brand or feature"
            value={query}
            onChange={(event) => filter(category, event.target.value)}
          />
        </label>
      </div>
      <div className={styles.categories} role="group" aria-label="Filter by department">
        {options.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={category === value}
            onClick={() => filter(value, query)}
          >
            {label}
          </button>
        ))}
      </div>
      <label className={styles.departments}>
        Department
        <select value={category} onChange={(event) => filter(event.target.value, query)}>
          {options.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className={styles.tally}>
        <span role="status">
          {results.length} {results.length === 1 ? "item" : "items"}
        </span>
        {(category !== "all" || query) && (
          <button type="button" onClick={() => filter("all", "")}>
            Clear filters
          </button>
        )}
      </div>
      {results.length === 0 ? (
        <p>
          No matches for this search.{" "}
          <Link className={styles.direct} href="/contact?type=rental">
            Send us your equipment list
          </Link>
          .
        </p>
      ) : (
        <ul className={styles.items}>
          {results.map((item) => (
            <li key={item.id}>
              <Link href={`/rentals/${item.slug}`} prefetch={false}>
                <CatalogMedia kind="thumb" src={item.imageUrl} alt="" />
                <div>
                  <span className={styles.label}>{names.get(item.category) || services[item.category]}</span>
                  <h3>{item.name}</h3>
                  {referenceOnly(item) && <small className={styles.exampleNote}>Reference photo only</small>}
                </div>
                <ChevronRight aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
