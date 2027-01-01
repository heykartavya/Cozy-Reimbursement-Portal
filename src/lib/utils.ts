import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(dateString: string) {
  if (!dateString) return "";
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString);
  const date = dateOnlyMatch
    ? new Date(Number(dateOnlyMatch[1]), Number(dateOnlyMatch[2]) - 1, Number(dateOnlyMatch[3]))
    : new Date(dateString);
  if (isNaN(date.getTime())) return dateString;
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export const SUBMITTERS = [
  "Jitendra",
  "Neil",
  "Naveena",
  "Suresh",
  "Manjunath",
  "Usman",
  "Kartavya",
];

export const CATEGORIES = [
  "Marketing",
  "Operations",
  "Travel",
  "Food & Beverage",
  "Office Supplies",
  "Miscellaneous",
];
