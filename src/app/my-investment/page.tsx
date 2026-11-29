import type { Metadata } from "next";
import { MyInvestment } from "@/components/my-investment";
export const metadata: Metadata = { title: "My Investment", robots: { index: false, follow: false } };
export default function MyInvestmentPage() { return <MyInvestment />; }
