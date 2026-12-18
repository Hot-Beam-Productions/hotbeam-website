import type { ProjectItem, RentalItem } from "./types";

export type ContentSection = {
  key: string;
  label: string;
  group: string;
  path: string;
  published: Record<string, unknown> | null;
  draft: Record<string, unknown> | null;
  revision: number;
  publishedAt?: string;
  updatedAt?: string;
};

export const projectTemplate = {
  id: "",
  slug: "",
  title: "",
  location: "",
  eventDate: "",
  eventType: "",
  client: "",
  role: "",
  performer: "",
  partner: "",
  services: [],
  description: "",
  longDescription: "",
  mainImageUrl: "",
  listingImageUrl: "",
  gallery: [],
  photoCredit: "",
  instagramPostUrl: "",
  featured: false,
  hidden: false,
  order: 100,
  seoTitle: "",
  seoDescription: "",
} satisfies ProjectItem;

export const rentalTemplate = {
  id: "",
  slug: "",
  name: "",
  brand: "",
  category: "lighting",
  description: "",
  specs: [],
  frequentlyRentedTogether: [],
  imageUrl: "",
  referencePhoto: false,
  hidden: false,
  order: 100,
  seoTitle: "",
  seoDescription: "",
} satisfies RentalItem;
