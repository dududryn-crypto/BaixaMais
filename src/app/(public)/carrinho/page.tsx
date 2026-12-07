import type { Metadata } from "next";
import { ListPage } from "@/components/lists/list-page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Carrinho", robots: { index: false, follow: false } };

export default function CartPage() {
  return <ListPage kind="CART" />;
}
