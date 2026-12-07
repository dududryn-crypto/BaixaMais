import type { Metadata } from "next";
import { ListPage } from "@/components/lists/list-page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Lista de desejos", robots: { index: false, follow: false } };

export default function WishlistPage() {
  return <ListPage kind="WISHLIST" />;
}
