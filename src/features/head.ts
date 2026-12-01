export function pageHead(
  title: string,
  description = "Order freshly prepared Chicken Maggi with Maggi Express, delivered directly to your hostel room.",
) {
  return {
    meta: [
      { title: title + " | Maggi Express" },
      { name: "description", content: description },
      { property: "og:title", content: title + " | Maggi Express" },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  };
}
