// Report-only while the owner verifies OAuth, charts and the shared market socket.
// Inline styles/scripts are used by Next and the chart workspace.
const csp=[
 "default-src 'self'",
 "base-uri 'self'",
 "object-src 'none'",
 "frame-ancestors 'none'",
 "form-action 'self' https://accounts.google.com https://*.supabase.co",
 "script-src 'self' 'unsafe-inline' https://accounts.google.com",
 "style-src 'self' 'unsafe-inline'",
 "img-src 'self' data: blob: https://cdn.brandfetch.io https://img.logo.dev https://*.googleusercontent.com",
 "font-src 'self' data:",
 "connect-src 'self' https://*.supabase.co https://accounts.google.com https://radar-market-stream.jameswaweru377.workers.dev wss://radar-market-stream.jameswaweru377.workers.dev",
 "frame-src 'self' https://accounts.google.com",
 "worker-src 'self' blob:",
].join("; ");
export const securityHeaders=[
 {key:"X-Content-Type-Options",value:"nosniff"},
 {key:"X-Frame-Options",value:"DENY"},
 {key:"Referrer-Policy",value:"strict-origin-when-cross-origin"},
 {key:"Permissions-Policy",value:"camera=(), microphone=(), geolocation=(), payment=(), usb=()"},
 {key:"Strict-Transport-Security",value:"max-age=31536000"},
 {key:"Content-Security-Policy-Report-Only",value:csp},
];
