import {createCipheriv,createECDH,hkdfSync,randomBytes} from "node:crypto";
/** RFC 8291 / RFC 8188 single-record aes128gcm. Optional inputs only for published vector tests. */
export function encryptPushPayload(payload:Buffer,recipient:Buffer,auth:Buffer,salt=randomBytes(16),privateKey?:Buffer):Buffer{
 if(payload.length>3993||recipient.length!==65||recipient[0]!==4||auth.length!==16||salt.length!==16)throw Error("Invalid push payload");
 const sender=createECDH("prime256v1");if(privateKey)sender.setPrivateKey(privateKey);else sender.generateKeys();
 const publicKey=sender.getPublicKey(),shared=sender.computeSecret(recipient);
 const ikm=Buffer.from(hkdfSync("sha256",shared,auth,Buffer.concat([Buffer.from("WebPush: info\0"),recipient,publicKey]),32));
 const key=Buffer.from(hkdfSync("sha256",ikm,salt,Buffer.from("Content-Encoding: aes128gcm\0"),16));
 const nonce=Buffer.from(hkdfSync("sha256",ikm,salt,Buffer.from("Content-Encoding: nonce\0"),12));
 const cipher=createCipheriv("aes-128-gcm",key,nonce);
 const encrypted=Buffer.concat([cipher.update(Buffer.concat([payload,Buffer.from([2])])),cipher.final(),cipher.getAuthTag()]);
 const header=Buffer.alloc(21);salt.copy(header);header.writeUInt32BE(4096,16);header[20]=65;
 return Buffer.concat([header,publicKey,encrypted]);
}
