import type { Metadata } from "next";
import { RadarLogin } from "@/components/radar-login";
export const metadata:Metadata={title:"Sign in",robots:{index:false,follow:false}};
export default function LoginPage(){return <RadarLogin/>;}
