import { NextResponse } from "next/server";
import { readUsdKes } from "../../../lib/exchange-rate.server";
export async function GET(){
 try {return NextResponse.json(await readUsdKes());}
 catch {return NextResponse.json({error:"Exchange rate unavailable"},{status:503});}
}
