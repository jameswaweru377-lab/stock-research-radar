"use client";

import { useEffect, useId, useRef, useState } from "react";
import styles from "./market-globe.module.css";

const centres = [
  { name: "New York", zone: "America/New_York", lat: 40.71, lon: -74.01 },
  { name: "London", zone: "Europe/London", lat: 51.51, lon: -0.13 },
  { name: "Tokyo", zone: "Asia/Tokyo", lat: 35.68, lon: 139.69 },
  { name: "Nairobi", zone: "Africa/Nairobi", lat: -1.29, lon: 36.82 },
] as const;
const radians = (degrees: number) => degrees * Math.PI / 180;

const vertex = `
  attribute vec2 position;
  varying vec2 uv;
  void main() { uv = position; gl_Position = vec4(position, 0.0, 1.0); }
`;
const fragment = `
  precision mediump float;
  varying vec2 uv;
  uniform vec2 scale;
  uniform vec2 centre;
  uniform float spin;
  uniform vec3 gridColor;
  const float PI = 3.14159265359;
  float marker(vec2 ll, vec3 normal) {
    vec3 city = vec3(cos(ll.x) * sin(ll.y), sin(ll.x), cos(ll.x) * cos(ll.y));
    float d = distance(city, normal);
    return 1.0 - smoothstep(0.025, 0.085, d);
  }
  void main() {
    vec2 p = uv * scale;
    float r = length(p);
    float halo = exp(-5.5 * abs(r - 0.91)) * 0.12;
    if (r > 0.93) { gl_FragColor = vec4(gridColor, halo * (1.0 - smoothstep(0.93, 1.18, r))); return; }
    vec2 q = p / 0.93;
    vec3 view = vec3(q, sqrt(max(0.0, 1.0 - dot(q, q))));
    float lat = centre.x;
    float lon = centre.y + spin;
    vec3 tilted = vec3(view.x, cos(lat) * view.y + sin(lat) * view.z, -sin(lat) * view.y + cos(lat) * view.z);
    vec3 n = vec3(cos(lon) * tilted.x + sin(lon) * tilted.z, tilted.y, -sin(lon) * tilted.x + cos(lon) * tilted.z);
    float latitude = asin(clamp(n.y, -1.0, 1.0));
    float longitude = atan(n.x, n.z);
    float meridian = abs(sin(longitude * 6.0));
    float parallel = abs(sin(latitude * 8.0));
    float mesh = 1.0 - smoothstep(0.025, 0.11, min(meridian, parallel));
    float city = max(max(marker(vec2(0.7105, -1.2917), n), marker(vec2(0.8990, -0.0023), n)),
                     max(marker(vec2(0.6227, 2.4380), n), marker(vec2(-0.0225, 0.6426), n)));
    float selected = marker(centre, n);
    float limb = smoothstep(0.73, 0.93, r);
    float rim = smoothstep(0.888, 0.93, r);
    float opacity = 0.045 + mesh * (0.31 + limb * 0.13) + rim * 0.48 + city * 0.45;
    vec3 color = mix(gridColor, vec3(0.19, 0.82, 0.67), city);
    color = mix(color, vec3(0.36, 0.95, 0.79), selected);
    gl_FragColor = vec4(color, min(1.0, opacity + selected * 0.35));
  }
`;

function compile(gl: WebGLRenderingContext, kind: number, source: string) {
  const shader = gl.createShader(kind);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

// The wire globe is deliberately geographical only: dots represent financial
// centres, not live quotes, exchange status, traded volume or price predictions.
export function MarketGlobe() {
  const labelId = useId();
  const [selected, setSelected] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderRef = useRef<(index: number, spin: number) => void>(() => {});
  const centre = centres[selected];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let context: WebGLRenderingContext | null;
    try { context = canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: false, powerPreference: "low-power" }); }
    catch { return; }
    if (!context) return;
    const gl = context;
    const vs = compile(gl, gl.VERTEX_SHADER, vertex);
    const fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
    const program = gl.createProgram();
    const buffer = gl.createBuffer();
    if (!vs || !fs || !program || !buffer) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      if (program) gl.deleteProgram(program);
      if (buffer) gl.deleteBuffer(buffer);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      gl.deleteBuffer(buffer);
      return;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "position");
    if (position < 0) { gl.deleteBuffer(buffer); gl.deleteProgram(program); return; }
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const scale = gl.getUniformLocation(program, "scale");
    const location = gl.getUniformLocation(program, "centre");
    const spinUniform = gl.getUniformLocation(program, "spin");
    const gridColor = gl.getUniformLocation(program, "gridColor");
    let index = 0, angle = 0, lost = false;
    const draw = (nextIndex: number, nextAngle: number) => {
      index = nextIndex; angle = nextAngle;
      if (lost || gl.isContextLost()) return;
      const { width, height } = canvas.getBoundingClientRect();
      if (width <= 0 || height <= 0) return;
      const dpi = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.round(width * dpi)), h = Math.max(1, Math.round(height * dpi));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      const aspect = w / h;
      gl.viewport(0, 0, w, h);
      gl.uniform2f(scale, Math.max(1.18, 1.18 * aspect), Math.max(1.18, 1.18 / aspect));
      gl.uniform2f(location, radians(centres[index].lat), radians(centres[index].lon));
      gl.uniform1f(spinUniform, angle);
      const dark = document.documentElement.dataset.theme === "dark";
      gl.uniform3f(gridColor, dark ? 0.72 : 0.36, dark ? 0.59 : 0.22, dark ? 1.0 : 0.86);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      canvas.dataset.rendered = "true";
    };
    const contextLost = () => { lost = true; delete canvas.dataset.rendered; };
    canvas.addEventListener("webglcontextlost", contextLost);
    renderRef.current = draw;
    const resize = new ResizeObserver(() => draw(index, angle));
    resize.observe(canvas);
    const theme = new MutationObserver(() => draw(index, angle));
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    draw(index, angle);
    return () => {
      resize.disconnect(); theme.disconnect();
      canvas.removeEventListener("webglcontextlost", contextLost);
      renderRef.current = () => {};
      delete canvas.dataset.rendered;
      gl.disableVertexAttribArray(position);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    };
  }, []);

  useEffect(() => {
    renderRef.current(selected, 0);
    if (!spinning || !canvasRef.current || !canvasRef.current.dataset.rendered) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0, start = 0, visible = false;
    const update = (time: number) => {
      if (!visible || document.hidden || motion.matches || !canvasRef.current?.dataset.rendered) { start = 0; return; }
      if (!start) start = time;
      renderRef.current(selected, (time - start) * 0.0002);
      frame = requestAnimationFrame(update);
    };
    const refresh = () => {
      cancelAnimationFrame(frame); start = 0;
      if (visible && !document.hidden && !motion.matches) frame = requestAnimationFrame(update);
    };
    const visibility = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting);
      refresh();
    });
    visibility.observe(canvasRef.current);
    document.addEventListener("visibilitychange", refresh);
    motion.addEventListener("change", refresh);
    return () => {
      cancelAnimationFrame(frame); visibility.disconnect();
      document.removeEventListener("visibilitychange", refresh);
      motion.removeEventListener("change", refresh);
    };
  }, [selected, spinning]);

  return (
    <section className={styles.globe} aria-labelledby={labelId}>
      <div className={styles.visual} aria-hidden="true">
        <svg viewBox="0 0 120 120" className={styles.fallback}>
          <circle cx="60" cy="60" r="45" fill="currentColor" fillOpacity=".035" stroke="currentColor" strokeWidth="1.4"/>
          <g fill="currentColor" fillOpacity=".2" stroke="currentColor" strokeWidth=".5" opacity=".9">
            <path d="M30 35 38 25 49 24 58 29 62 36 56 43 49 46 46 53 52 59 48 63 42 56 34 52 29 44Z"/>
            <path d="M52 61 59 59 67 64 70 74 64 86 61 95 56 91 54 80 50 73Z"/>
            <path d="M70 25 77 26 79 34 73 41 67 35Z"/>
            <path d="M90 43 99 39 104 49 97 53 88 52 83 57 79 53 82 48Z"/>
            <path d="M88 55 95 57 99 65 93 77 88 80 82 69 81 61Z"/>
          </g>
          <g fill="currentColor" opacity=".85">{[[42,39],[44,42],[49,39],[51,43],[54,44],[57,69],[61,73],[63,77],[92,49],[95,48]].map(([x,y]) => <circle key={x+":"+y} cx={x} cy={y} r="1.1"/>)}</g>
          <ellipse cx="60" cy="60" rx="22" ry="45" fill="none" stroke="currentColor" opacity=".7"/>
          <ellipse cx="60" cy="60" rx="37" ry="45" fill="none" stroke="currentColor" opacity=".35"/>
          {[36,60,84].map(y => <ellipse key={y} cx="60" cy={y} rx={y === 60 ? 45 : 38} ry={y === 60 ? 2 : 9} fill="none" stroke="currentColor" opacity=".45"/>)}
          <circle cx="60" cy="60" r="3.6" fill="#34d399" stroke="currentColor" strokeWidth="1.2"/>
        </svg>
        <canvas ref={canvasRef} className={styles.canvas}/>
      </div>
      <div className={styles.content}>
        <h3 id={labelId}>Global market centres</h3>
        <p>Geographic context only · no live session status</p>
        <label className={styles.visuallyHidden} htmlFor={labelId + "-city"}>Centre the globe on</label>
        <div className={styles.controls}>
          <select id={labelId + "-city"} value={selected} onChange={event => setSelected(Number(event.target.value))}>
            {centres.map((city, index) => <option value={index} key={city.zone}>{city.name}</option>)}
          </select>
          <button className={styles.rotate} type="button" aria-pressed={spinning} onClick={() => setSpinning(value => !value)}>{spinning ? "Pause" : "Rotate"}</button>
        </div>
        <p className={styles.zone}>{centre.zone}</p>
      </div>
    </section>
  );
}
