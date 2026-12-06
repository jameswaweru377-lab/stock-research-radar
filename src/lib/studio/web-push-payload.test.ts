import {it,expect} from "vitest";
import {encryptPushPayload} from "./web-push-payload";
it("matches RFC 8291 section 5 published encryption vector",()=>{
 const b=(s:string)=>Buffer.from(s,"base64url");
 const bytes=encryptPushPayload(b("V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24"),b("BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"),b("BTBZMqHH6r4Tts7J_aSIgg"),b("DGv6ra1nlYgDCS1FRnbzlw"),b("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"));
 expect(bytes.toString("base64url")).toBe("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
 expect(()=>encryptPushPayload(Buffer.alloc(3994),Buffer.alloc(65),Buffer.alloc(16))).toThrow();
});
